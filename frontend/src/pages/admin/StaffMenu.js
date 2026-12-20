import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import {
  ArrowRight,
  AlertTriangle,
  Activity,
  Bot,
  Award,
  Banknote,
  BarChart3,
  BellRing,
  BookOpen,
  Building2,
  CalendarDays,
  Eye,
  FileCode2,
  FileSearch,
  FileText,
  FolderKanban,
  Headphones,
  HeartHandshake,
  KeyRound,
  Layers3,
  LayoutDashboard,
  Link2,
  Megaphone,
  Search,
  ShieldAlert,
  ShieldCheck,
  MessageSquare,
  RefreshCw,
  Rocket,
  Store,
  Users,
  Video,
} from 'lucide-react';
import { SOCIAL_PRODUCT_NAME } from '../../components/SocialBrand';
import { Layout } from '../../components/Layout';
import { adminPanelRoles, userCanAccessAdminRoles } from '../../components/ProtectedRoute';
import { useAuth } from '../../contexts/AuthContext';
import { getCurrentHostname } from '../../lib/portalHost';
import AdminOverview from './AdminOverview';

const sections = [
  {
    title: 'Core Operations',
    description: 'Day-to-day release review, queue management, and delivery workflows.',
    items: [
      { label: 'Staff Helper', href: '/admin/staff-helper', icon: Bot, tone: 'from-cyan-500/20 to-blue-400/10', roles: adminPanelRoles.staffHelper },
      { label: 'Boardroom Overview', href: '/admin/boardroom', icon: LayoutDashboard, tone: 'from-[#0070f3]/20 to-cyan-400/10', roles: adminPanelRoles.boardroom },
      { label: 'Needs Attention', href: '/admin/needs-attention', icon: AlertTriangle, tone: 'from-amber-500/20 to-yellow-400/10', roles: adminPanelRoles.needsAttention },
      { label: 'Queue', href: '/admin/queue', icon: FolderKanban, tone: 'from-blue-500/20 to-sky-400/10', roles: adminPanelRoles.queue },
      { label: 'Risk Queue', href: '/admin/risk-queue', icon: ShieldAlert, tone: 'from-red-500/20 to-orange-400/10', roles: adminPanelRoles.queue },
      { label: 'Releases', href: '/admin/releases', icon: Headphones, tone: 'from-violet-500/20 to-fuchsia-400/10', roles: adminPanelRoles.releaseManager },
      { label: 'TRB Links', href: '/admin/ffm', icon: Link2, tone: 'from-lime-500/20 to-emerald-400/10', roles: adminPanelRoles.presaves },
      { label: 'Presaves', href: '/admin/presaves', icon: Link2, tone: 'from-emerald-500/20 to-cyan-400/10', roles: adminPanelRoles.presaves },
      { label: 'TRB Store', href: '/admin/store', icon: Store, tone: 'from-[#2f6df6]/20 to-cyan-400/10', roles: adminPanelRoles.releaseManager },
      { label: 'Catalog Import', href: '/admin/releases?tool=catalog-import', icon: FileSearch, tone: 'from-cyan-500/20 to-blue-400/10', roles: adminPanelRoles.releaseManager },
      { label: 'Takedowns', href: '/admin/takedowns', icon: BellRing, tone: 'from-rose-500/20 to-red-400/10', roles: adminPanelRoles.takedowns },
      { label: 'Export', href: '/admin/export', icon: BarChart3, tone: 'from-emerald-500/20 to-lime-400/10', roles: adminPanelRoles.export },
      { label: 'DDEX', href: '/admin/ddex', icon: FileCode2, tone: 'from-blue-500/20 to-cyan-400/10', roles: adminPanelRoles.ddex },
      { label: 'DDEX Test Creator', href: '/admin/ddex-test-creator', icon: FileCode2, tone: 'from-sky-500/20 to-blue-400/10', roles: adminPanelRoles.ddex },
      { label: 'Special Access', href: '/admin/special-access', icon: KeyRound, tone: 'from-amber-500/20 to-orange-400/10', roles: adminPanelRoles.specialAccess },
    ],
  },
  {
    title: 'Finance',
    description: 'Money movement, billing, and payout operations.',
    items: [
      { label: 'Bank', href: '/admin/bank', icon: Banknote, tone: 'from-emerald-500/20 to-teal-400/10', roles: adminPanelRoles.bank },
      { label: 'Billing', href: '/admin/billing', icon: BarChart3, tone: 'from-cyan-500/20 to-blue-400/10', roles: adminPanelRoles.billing },
      { label: 'Compliance', href: '/admin/compliance', icon: ShieldCheck, tone: 'from-slate-500/20 to-zinc-400/10', roles: adminPanelRoles.compliance },
      { label: 'Owner Vault', href: '/admin/owner-vault', icon: KeyRound, tone: 'from-stone-500/20 to-neutral-400/10', roles: adminPanelRoles.ownerVault },
      { label: 'Boardroom Documents', href: '/admin/boardroom/documents', icon: FileText, tone: 'from-cyan-500/20 to-blue-400/10', roles: adminPanelRoles.boardroom },
    ],
  },
  {
    title: 'Security',
    description: 'Claims, compliance, and rights-clearance tooling.',
    items: [
      { label: 'Content ID Apps', href: '/admin/content-id', icon: Video, tone: 'from-slate-500/20 to-zinc-400/10', roles: adminPanelRoles.contentId },
      { label: 'ACRCloud Scanner', href: '/admin/acrcloud-scanner', icon: Search, tone: 'from-sky-500/20 to-blue-400/10', roles: adminPanelRoles.acrCloud },
      { label: 'MFEB', href: '/admin/mfeb', icon: ShieldCheck, tone: 'from-[#0070f3]/20 to-emerald-400/10', roles: adminPanelRoles.mfeb },
    ],
  },
  {
    title: 'Publishing',
    description: 'Public-facing content, partnerships, and label publishing operations.',
    items: [
      { label: 'Partners', href: '/admin/partners', icon: HeartHandshake, tone: 'from-indigo-500/20 to-blue-400/10', roles: adminPanelRoles.partners },
      { label: 'Developer Keys', href: '/admin/developer', icon: KeyRound, tone: 'from-[#0070f3]/20 to-cyan-400/10', roles: adminPanelRoles.developer },
      { label: 'Careers', href: '/admin/careers', icon: BookOpen, tone: 'from-fuchsia-500/20 to-pink-400/10', roles: adminPanelRoles.careers },
      { label: 'News', href: '/admin/news', icon: Megaphone, tone: 'from-orange-500/20 to-amber-400/10', roles: adminPanelRoles.news },
      { label: SOCIAL_PRODUCT_NAME, href: '/admin/social', icon: MessageSquare, tone: 'from-violet-500/20 to-blue-400/10', roles: adminPanelRoles.social },
      { label: 'Added Updates', href: '/admin/added-updates', icon: RefreshCw, tone: 'from-[#0070f3]/20 to-cyan-400/10', roles: adminPanelRoles.news },
      { label: 'Status Page', href: '/admin/status', icon: Activity, tone: 'from-emerald-500/20 to-cyan-400/10', roles: adminPanelRoles.news },
      { label: 'Roadmap', href: '/admin/roadmap', icon: Rocket, tone: 'from-cyan-500/20 to-indigo-400/10', roles: adminPanelRoles.roadmap },
      { label: 'Marketing', href: '/admin/marketing', icon: Megaphone, tone: 'from-rose-500/20 to-pink-400/10', roles: adminPanelRoles.marketing },
      { label: 'Booking Calendar', href: '/admin/calendar', icon: CalendarDays, tone: 'from-blue-500/20 to-cyan-400/10', roles: adminPanelRoles.calendar },
      { label: 'OurDesigns', href: '/admin/ourdesignsadmin', icon: Building2, tone: 'from-emerald-500/20 to-teal-400/10', roles: adminPanelRoles.ourDesigns },
      { label: 'Artist Awards', href: '/admin/artist-awards', icon: Award, tone: 'from-amber-500/20 to-yellow-400/10', roles: adminPanelRoles.artistAwards },
      { label: 'Award Wall', href: '/admin/award-wall', icon: Eye, tone: 'from-yellow-500/20 to-amber-400/10', roles: adminPanelRoles.artistAwards },
      { label: 'Affiliates', href: '/admin/affiliates', icon: Building2, tone: 'from-cyan-500/20 to-sky-400/10', roles: adminPanelRoles.affiliates },
      { label: 'Demo Accounts', href: '/admin/demo-accounts', icon: KeyRound, tone: 'from-[#0070f3]/20 to-violet-400/10', roles: adminPanelRoles.demoAccounts },
      { label: 'Help Articles', href: '/admin/help-articles', icon: FileText, tone: 'from-emerald-500/20 to-lime-400/10', roles: adminPanelRoles.helpArticles },
      { label: 'Legal', href: '/admin/legal', icon: FileText, tone: 'from-slate-500/20 to-zinc-400/10', roles: adminPanelRoles.legal },
      { label: 'Company Policies', href: '/admin/company-policies', icon: ShieldCheck, tone: 'from-cyan-500/20 to-blue-400/10', roles: adminPanelRoles.home },
    ],
  },
  {
    title: 'People',
    description: 'Team access, staff records, tickets, and user support.',
    items: [
      { label: 'Staff', href: '/admin/staff', icon: Users, tone: 'from-blue-500/20 to-cyan-400/10', roles: adminPanelRoles.staff },
      { label: 'Staff Help', href: '/admin/staff-help', icon: Headphones, tone: 'from-amber-500/20 to-orange-400/10', roles: adminPanelRoles.staffHelp },
      { label: 'Public Staff', href: '/admin/site-staff', icon: Users, tone: 'from-indigo-500/20 to-violet-400/10', roles: adminPanelRoles.siteStaff },
      { label: 'Account Managers', href: '/admin/account-managers', icon: HeartHandshake, tone: 'from-sky-500/20 to-cyan-400/10', roles: adminPanelRoles.accountManagers },
      { label: 'Tickets', href: '/admin/tickets', icon: BellRing, tone: 'from-amber-500/20 to-orange-400/10', roles: adminPanelRoles.tickets },
      { label: 'Moderation', href: '/admin/moderation', icon: Users, tone: 'from-amber-500/20 to-red-400/10', roles: adminPanelRoles.users },
      { label: 'Users', href: '/admin/users', icon: Users, tone: 'from-violet-500/20 to-fuchsia-400/10', roles: adminPanelRoles.users },
    ],
  },
  {
    title: 'Enterprise',
    description: 'Enterprise access approvals and internal program controls.',
    items: [
      { label: 'Enterprise Access Portals', href: '/admin/enterprise-access-portals', icon: Building2, tone: 'from-[#0070f3]/20 to-cyan-400/10', roles: adminPanelRoles.enterpriseAccess },
      { label: 'DistroGrid', href: '/admin/distrogrid', icon: Layers3, tone: 'from-violet-500/20 to-emerald-400/10', roles: adminPanelRoles.distroGrid },
      { label: 'Lyrics', href: '/admin/lyrics', icon: Headphones, tone: 'from-rose-500/20 to-red-400/10', roles: adminPanelRoles.lyrics },
    ],
  },
];

function MenuCard({ item }) {
  const Icon = item.icon;
  const content = (
      <Card className="h-full overflow-hidden border-white/10 bg-white/[0.03] transition-all duration-300 group-hover:-translate-y-1 group-hover:border-white/20 group-hover:bg-white/[0.05]">
        <CardHeader className={`rounded-t-xl border-b border-white/5 bg-gradient-to-br ${item.tone} p-5`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-black/25 text-white shadow-lg shadow-black/20">
              <Icon className="h-5 w-5" />
            </div>
            <ArrowRight className="mt-1 h-4 w-4 text-white/50 transition-transform group-hover:translate-x-1" />
          </div>
          <CardTitle className="mt-6 text-lg font-semibold text-white">{item.label}</CardTitle>
          <CardDescription className="text-sm text-white/70">
            Open the {item.label.toLowerCase()} workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-5">
          <div className="flex items-center justify-between gap-3">
            <Badge className="border-white/10 bg-white/[0.04] text-white/75">Admin tool</Badge>
            <Button size="sm" className="bg-white text-black hover:bg-white/90">
              Open
            </Button>
          </div>
        </CardContent>
      </Card>
  );
  if (item.external) {
    return (
      <a href={item.href} target="_blank" rel="noreferrer" className="group block">
        {content}
      </a>
    );
  }
  return (
    <Link to={item.href} className="group block">
      {content}
    </Link>
  );
}

export default function AdminStaffMenu() {
  const { user } = useAuth();
  const canOpenBoardroom = userCanAccessAdminRoles(user, adminPanelRoles.boardroom);
  const canOpenQueue = userCanAccessAdminRoles(user, adminPanelRoles.queue);
  const visibleSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => userCanAccessAdminRoles(user, item.roles)),
    }))
    .filter((section) => section.items.length > 0);
  const totalItems = visibleSections.reduce((count, section) => count + section.items.length, 0);

  if (getCurrentHostname().startsWith('admin.')) {
    return <Layout><AdminOverview user={user} sections={visibleSections} /></Layout>;
  }

  return (
    <Layout>
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),transparent_30%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-6 sm:p-8 lg:p-10">
        <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#0070f3]/20 blur-3xl" />
        <div className="absolute -bottom-20 left-24 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">Admin Hub</Badge>
            <Badge className="border-white/10 bg-white/[0.04] text-white/70">{totalItems} tools</Badge>
          </div>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white sm:text-4xl">Admin Hub</h1>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-white/70 sm:text-base">
            This is the main internal landing page for staff. Pick a tool below to jump into reviews, finance, publishing,
            people, or enterprise operations.
          </p>

          {(canOpenBoardroom || canOpenQueue) && (
            <div className="mt-6 flex flex-wrap gap-3">
              {canOpenBoardroom && (
                <Button asChild className="bg-white text-black hover:bg-white/90">
                  <Link to="/admin/boardroom">Open boardroom</Link>
                </Button>
              )}
              {canOpenQueue && (
                <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                  <Link to="/admin/queue">Go to queue</Link>
                </Button>
              )}
            </div>
          )}
        </motion.div>
      </div>

      <div className="mt-8 grid gap-8">
        {visibleSections.map((section, index) => (
          <motion.section
            key={section.title}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.08 * index }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-unbounded text-xl font-semibold text-white">{section.title}</h2>
                <p className="mt-1 max-w-2xl text-sm text-white/60">{section.description}</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {section.items.map((item) => (
                <MenuCard key={item.href} item={item} />
              ))}
            </div>
          </motion.section>
        ))}
      </div>
    </Layout>
  );
}
