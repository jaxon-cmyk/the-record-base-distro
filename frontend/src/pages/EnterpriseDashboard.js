import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { BarChart3, Building2, DollarSign, FileVideo, ShieldCheck, Users } from 'lucide-react';

const navCards = [
  { href: '/enterprise/dashboard/catalog', title: 'Catalog', desc: 'Release history and delivery tracking.', icon: BarChart3 },
  { href: '/enterprise/dashboard/vevo', title: 'Vevo Distribution', desc: 'Manual video submission and file audit workflow.', icon: FileVideo },
  { href: '/enterprise/dashboard/team', title: 'Team Management', desc: 'Enterprise seat control and invites.', icon: Users },
  { href: '/enterprise/dashboard/finance', title: 'Finance', desc: 'Royalties, balances, and payout oversight.', icon: DollarSign },
];

export default function EnterpriseDashboard({ section = 'home' }) {
  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] bg-black px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(192,192,192,0.12),rgba(0,0,0,0.96)_60%)] p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <div className="mb-3 flex items-center gap-2">
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">System Status: Online</Badge>
                  <Badge className="border-white/10 bg-white/5 text-white/70">Private Enterprise Portal</Badge>
                </div>
                <h1 className="font-unbounded text-3xl text-white">Enterprise Dashboard</h1>
                <p className="mt-3 max-w-2xl text-sm leading-7 text-white/70">
                  Locked environment for partner labels and enterprise teams only.
                </p>
              </div>
              <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
                <Link to="/enterprise/dashboard/team">Open Team Management</Link>
              </Button>
            </div>
          </div>

          {section === 'home' && (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-white/10 bg-white/[0.04] text-white">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-white"><BarChart3 className="h-5 w-5 text-[#c0c0c0]" />Release Count</CardTitle>
                  </CardHeader>
                  <CardContent className="text-3xl font-semibold">128</CardContent>
                </Card>
                <Card className="border-white/10 bg-white/[0.04] text-white">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-white"><ShieldCheck className="h-5 w-5 text-[#c0c0c0]" />Vevo Verified</CardTitle>
                  </CardHeader>
                  <CardContent className="text-3xl font-semibold">Pending Setup</CardContent>
                </Card>
                <Card className="border-white/10 bg-white/[0.04] text-white">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-white"><DollarSign className="h-5 w-5 text-[#c0c0c0]" />Label Balance</CardTitle>
                  </CardHeader>
                  <CardContent className="text-3xl font-semibold">$24,860.00</CardContent>
                </Card>
              </div>

              <div className="mt-6 grid gap-4 lg:grid-cols-2">
                {navCards.map(({ href, title, desc, icon: Icon }) => (
                  <Link key={title} to={href} className="group rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition hover:bg-white/[0.06]">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-black/70">
                        <Icon className="h-5 w-5 text-[#c0c0c0]" />
                      </div>
                      <div>
                        <h2 className="font-unbounded text-xl text-white">{title}</h2>
                        <p className="mt-1 text-sm text-white/60">{desc}</p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}

          {section !== 'home' && (
            <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-white">
              <p className="text-sm uppercase tracking-[0.3em] text-[#c0c0c0]">{section}</p>
              <h2 className="mt-3 font-unbounded text-2xl text-white">Private Workspace Area</h2>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-white/70">
                This section is reserved for enterprise-only workflow controls. Use the sidebar to open Team Management or switch into another module.
              </p>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
