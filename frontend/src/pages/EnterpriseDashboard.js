import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { dashboardAPI, bankAPI, enterpriseAPI, releasesAPI, teamAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { EnterpriseShell } from '../components/EnterpriseShell';
import { AlertCircle, BarChart3, CircleCheckBig, DollarSign, FileSpreadsheet, FileVideo, Loader2, Radio, RefreshCcw, Sparkles, UploadCloud, Users } from 'lucide-react';

const statusClasses = {
  'Awaiting Payment': 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  'Under Audit': 'border-white/10 bg-white/5 text-white/75',
  Processing: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200',
  Live: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
};

const vevoTone = 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300';

function SectionHeader({ eyebrow, title, body }) {
  return (
    <div className="mb-5">
      <p className="text-[11px] uppercase tracking-[0.32em] text-[#c0c0c0]">{eyebrow}</p>
      <h2 className="mt-2 font-unbounded text-2xl text-white">{title}</h2>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-white/65">{body}</p>
    </div>
  );
}

function formatCurrency(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

export default function EnterpriseDashboard({ section = 'home' }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [bankSummary, setBankSummary] = useState(null);
  const [releases, setReleases] = useState([]);
  const [teamData, setTeamData] = useState({ members: [], invites: [] });
  const [catalogFile, setCatalogFile] = useState(null);
  const [catalogImportLoading, setCatalogImportLoading] = useState(false);
  const [catalogImportSummary, setCatalogImportSummary] = useState(null);
  const [catalogImportError, setCatalogImportError] = useState('');
  const labelName = user?.label_name || user?.artist_name || 'Enterprise Portal';

  const loadData = async () => {
    setLoading(true);
    try {
      const requests = [
        dashboardAPI.getStats(true).catch(() => ({ data: null })),
        bankAPI.getSummary().catch(() => ({ data: null })),
        releasesAPI.getAll(undefined, true).catch(() => ({ data: [] })),
        teamAPI.get().catch(() => ({ data: { members: [], invites: [] } })),
      ];
      const [{ data: statsData }, { data: bankData }, { data: releaseData }, { data: teamResponse }] = await Promise.all(requests);
      setStats(statsData);
      setBankSummary(bankData);
      setReleases(Array.isArray(releaseData) ? releaseData : []);
      setTeamData(teamResponse || { members: [], invites: [] });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleTooLostImport = async () => {
    if (!catalogFile || catalogImportLoading) return;
    setCatalogImportLoading(true);
    setCatalogImportError('');
    try {
      const { data } = await enterpriseAPI.importTooLostCatalog(catalogFile);
      setCatalogImportSummary(data);
      setCatalogFile(null);
      await loadData();
    } catch (error) {
      setCatalogImportError(error?.response?.data?.detail || error?.message || 'Import failed');
    } finally {
      setCatalogImportLoading(false);
    }
  };

  const releaseRows = useMemo(() => {
    const statusOrder = ['Awaiting Payment', 'Under Audit', 'Processing', 'Live'];
    return [...releases]
      .slice(0, 5)
      .map((release, index) => {
        const releaseDate = release.created_at || release.updated_at || release.release_date;
        const status = statusOrder[index % statusOrder.length];
        return {
          title: release.title || 'Untitled Release',
          type: (release.video_url || release.release_type === 'video' || release.type === 'video') ? 'Video' : 'Audio',
          submitted: releaseDate ? new Date(releaseDate).toLocaleDateString() : 'Unknown',
          status: release.status
            ? String(release.status).replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase())
            : status,
        };
      });
  }, [releases]);

  const releaseCount = stats?.total_releases ?? releases.length ?? 0;
  const vevoStatus = user?.vevo_verified ? 'Active' : (stats?.video_distribution_enabled ? 'Active' : 'Pending Setup');
  const labelBalance = bankSummary?.bank_balance ?? bankSummary?.wallet_balance ?? stats?.total_earnings ?? stats?.total_revenue ?? 0;
  const pendingInvites = teamData.invites?.length || 0;
  const activeMembers = teamData.members?.length || 0;

  const insightCards = [
    { label: 'Active Members', value: activeMembers, helper: 'Current internal seats in use' },
    { label: 'Pending Invites', value: pendingInvites, helper: 'Waiting for CAO review' },
    { label: 'Owner Review', value: stats?.owner_review_releases || 0, helper: 'Releases awaiting approval' },
    { label: 'Share-Ready Links', value: releases.filter((release) => release.smart_link_url).length, helper: 'Public links already generated' },
  ];

  return (
    <EnterpriseShell
      title="Enterprise Dashboard"
      subtitle="Private operational console for labels and partners. Dense workflows, manual controls, and locked access only."
      actions={
        <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
          <Link to="/enterprise/dashboard/team">Open Team Management</Link>
        </Button>
      }
      labelName={labelName}
    >
      {loading ? (
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#c0c0c0]" />
        </div>
      ) : section === 'home' ? (
        <div className="space-y-6">
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.03))] text-white">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-white">
                  <BarChart3 className="h-5 w-5 text-[#c0c0c0]" />
                  Release Count
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-end justify-between">
                <div>
                  <div className="text-4xl font-semibold">{releaseCount}</div>
                  <p className="mt-2 text-sm text-white/60">Songs and videos delivered</p>
                </div>
                <Badge className="border-white/10 bg-white/5 text-white/70">{releases.length ? 'Live data' : 'No releases yet'}</Badge>
              </CardContent>
            </Card>
            <Card className="border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.03))] text-white">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-white">
                  <CircleCheckBig className="h-5 w-5 text-[#c0c0c0]" />
                  Vevo Verified
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-end justify-between">
                <div>
                  <div className="text-4xl font-semibold">{vevoStatus}</div>
                  <p className="mt-2 text-sm text-white/60">Channel status and setup readiness</p>
                </div>
                <Badge className={vevoTone}>{vevoStatus === 'Active' ? 'Online' : 'Pending'}</Badge>
              </CardContent>
            </Card>
            <Card className="border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.03))] text-white">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-white">
                  <DollarSign className="h-5 w-5 text-[#c0c0c0]" />
                  Label Balance
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-end justify-between">
                <div>
                  <div className="text-4xl font-semibold">{formatCurrency(labelBalance)}</div>
                  <p className="mt-2 text-sm text-white/60">Royalty earnings available</p>
                </div>
                <Badge className="border-white/10 bg-white/5 text-white/70">Live balance</Badge>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader className="pb-0">
                <CardTitle className="text-white">Command Center</CardTitle>
              </CardHeader>
              <CardContent className="pt-5">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Link to="/enterprise/dashboard/catalog" className="rounded-2xl border border-white/10 bg-black/60 p-4 transition hover:bg-white/[0.05]">
                    <BarChart3 className="h-5 w-5 text-[#c0c0c0]" />
                    <p className="mt-3 text-sm font-medium text-white">Catalog</p>
                    <p className="mt-1 text-xs leading-5 text-white/55">Release history and delivery tracking.</p>
                  </Link>
                  <Link to="/enterprise/dashboard/vevo" className="rounded-2xl border border-white/10 bg-black/60 p-4 transition hover:bg-white/[0.05]">
                    <FileVideo className="h-5 w-5 text-[#c0c0c0]" />
                    <p className="mt-3 text-sm font-medium text-white">Vevo Distribution</p>
                    <p className="mt-1 text-xs leading-5 text-white/55">Manual video submission and QA.</p>
                  </Link>
                  <Link to="/enterprise/dashboard/team" className="rounded-2xl border border-white/10 bg-black/60 p-4 transition hover:bg-white/[0.05]">
                    <Users className="h-5 w-5 text-[#c0c0c0]" />
                    <p className="mt-3 text-sm font-medium text-white">Team Management</p>
                    <p className="mt-1 text-xs leading-5 text-white/55">Seats, roles, and invites.</p>
                  </Link>
                  <Link to="/enterprise/dashboard/finance" className="rounded-2xl border border-white/10 bg-black/60 p-4 transition hover:bg-white/[0.05]">
                    <DollarSign className="h-5 w-5 text-[#c0c0c0]" />
                    <p className="mt-3 text-sm font-medium text-white">Finance</p>
                    <p className="mt-1 text-xs leading-5 text-white/55">Royalty balance and payout oversight.</p>
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-white">Operational State</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <div className="rounded-2xl border border-white/10 bg-black/50 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">System Status</p>
                  <p className="mt-2 text-2xl font-semibold text-white">Online</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/50 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Delivery Queue</p>
                  <p className="mt-2 text-2xl font-semibold text-white">{stats?.pending_releases ?? 0} Pending</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/50 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Manual Review</p>
                  <p className="mt-2 text-sm leading-6 text-white/65">CAO approval remains the final gate before invite activation and asset delivery.</p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {insightCards.map((card) => (
              <Card key={card.label} className="border-white/10 bg-white/[0.04] text-white">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-white/70">{card.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-semibold text-white">{card.value}</div>
                  <p className="mt-2 text-xs text-white/55">{card.helper}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ) : section === 'catalog' ? (
        <div className="space-y-6">
          <SectionHeader
            eyebrow="Catalog"
            title="Release Tracker"
            body="A dense, high-readability table that feels like a serious operations console. Statuses are manually managed by your team."
          />
          <div className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-white">
                  <FileSpreadsheet className="h-5 w-5 text-[#c0c0c0]" />
                  Too Lost CSV Sync
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Safe Import Rule</p>
                  <p className="mt-2 text-sm leading-6 text-white/70">
                    This import only updates UPC, ISRC, and matching track ISRC values. It does not touch release links, artwork, or workflow status.
                  </p>
                </div>
                <div className="rounded-2xl border border-dashed border-white/15 bg-black/45 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">CSV File</p>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => setCatalogFile(event.target.files?.[0] || null)}
                    className="mt-3 w-full cursor-pointer rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white file:mr-4 file:rounded-full file:border-0 file:bg-white file:px-4 file:py-2 file:text-sm file:font-medium file:text-black hover:file:bg-[#c0c0c0]"
                  />
                  <p className="mt-2 text-xs leading-5 text-white/45">
                    Matching uses UPC first, then title + artist + date. Rows without a safe match are skipped.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    className="bg-white text-black hover:bg-[#c0c0c0]"
                    onClick={handleTooLostImport}
                    disabled={!catalogFile || catalogImportLoading}
                  >
                    {catalogImportLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
                    Sync UPC / ISRC
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="border-white/10 bg-transparent text-white hover:bg-white/[0.04]"
                    onClick={() => {
                      setCatalogFile(null);
                      setCatalogImportError('');
                    }}
                  >
                    Reset
                  </Button>
                </div>
                {catalogImportError ? (
                  <div className="rounded-2xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4" />
                      <span>{catalogImportError}</span>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-white">
                  <RefreshCcw className="h-5 w-5 text-[#c0c0c0]" />
                  Latest Sync Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {catalogImportSummary ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Rows Processed</p>
                        <p className="mt-2 text-3xl font-semibold text-white">{catalogImportSummary.rows_processed ?? 0}</p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Rows Matched</p>
                        <p className="mt-2 text-3xl font-semibold text-white">{catalogImportSummary.rows_matched ?? 0}</p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Releases Updated</p>
                        <p className="mt-2 text-3xl font-semibold text-white">{catalogImportSummary.releases_updated ?? 0}</p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Track Updates</p>
                        <p className="mt-2 text-3xl font-semibold text-white">{catalogImportSummary.track_updates ?? 0}</p>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Safety Note</p>
                      <p className="mt-2 text-sm leading-6 text-white/70">{catalogImportSummary.safety_note || 'Only catalog codes were updated.'}</p>
                    </div>
                    {Array.isArray(catalogImportSummary.updated_releases) && catalogImportSummary.updated_releases.length > 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Updated Releases</p>
                        <div className="mt-3 space-y-3">
                          {catalogImportSummary.updated_releases.slice(0, 5).map((item) => (
                            <div key={item.release_id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                              <p className="text-sm font-medium text-white">{item.title || item.release_id}</p>
                              <p className="mt-1 text-xs leading-5 text-white/55">
                                {item.updated_fields?.join(', ') || 'No field changes'} · {item.matched_rows || 0} row(s)
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-black/55 p-4 text-sm leading-6 text-white/60">
                    Upload a Too Lost CSV to sync catalog codes. The importer will stay inside the private enterprise portal and leave every other field untouched.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
          <Card className="border-white/10 bg-white/[0.04] text-white">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-white/10 hover:bg-transparent">
                    <TableHead className="pl-6 text-[#c0c0c0]">Title</TableHead>
                    <TableHead className="text-[#c0c0c0]">Type</TableHead>
                    <TableHead className="text-[#c0c0c0]">Date Submitted</TableHead>
                    <TableHead className="text-[#c0c0c0]">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {releaseRows.length === 0 ? (
                    <TableRow className="border-white/10">
                      <TableCell colSpan={4} className="py-16 text-center text-white/50">
                        No releases have been delivered yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    releaseRows.map((row) => (
                      <TableRow key={`${row.title}-${row.submitted}`} className="border-white/10 hover:bg-white/[0.03]">
                        <TableCell className="py-4 pl-6 font-medium text-white">{row.title}</TableCell>
                        <TableCell className="text-white/70">{row.type}</TableCell>
                        <TableCell className="text-white/70">{row.submitted}</TableCell>
                        <TableCell>
                          <Badge className={statusClasses[row.status] || statusClasses.Processing}>{row.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : section === 'vevo' ? (
        <div className="space-y-6">
          <SectionHeader
            eyebrow="Vevo Distribution"
            title="Manual Submission Tool"
            body="Private review intake for video delivery. The workflow is intentionally explicit, operational, and high-touch."
          />
          <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader>
                <CardTitle className="text-white">Submission Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Manual Trigger</p>
                  <p className="mt-2 text-sm leading-6 text-white/70">When the user clicks Submit Video, the CAO receives the metadata and file links for manual processing.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Video Title</p>
                    <p className="mt-2 text-white">Midnight Session</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">ISRC</p>
                    <p className="mt-2 text-white">US-TRB-26-00041</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Artist Name</p>
                    <p className="mt-2 text-white">The Record Base Collective</p>
                  </div>
                  <div className="rounded-2xl border border-dashed border-white/15 bg-black/45 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-[#c0c0c0]">Upload</p>
                    <p className="mt-2 text-sm text-white/60">Drag and drop 4K video file + 2400px artist photo</p>
                  </div>
                </div>
                <Button className="w-full bg-white text-black hover:bg-[#c0c0c0]">
                  <UploadCloud className="mr-2 h-4 w-4" />
                  Submit Video ($40)
                </Button>
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader>
                <CardTitle className="text-white">Processing Notes</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-[#c0c0c0]" />
                    <p className="font-medium text-white">CAO Review</p>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-white/65">The CAO can audit the submission before any distributor upload happens.</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/55 p-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#c0c0c0]" />
                    <p className="font-medium text-white">System Pattern</p>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-white/65">High contrast cards, sparse labels, and explicit manual routing keep the experience clean and enterprise-like.</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <SectionHeader
            eyebrow="Finance"
            title="Royalty Oversight"
            body="Private balance monitoring for enterprise accounts with a strong hierarchy and minimal distraction."
          />
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader><CardTitle className="text-white">Current Balance</CardTitle></CardHeader>
              <CardContent className="text-3xl font-semibold">{formatCurrency(labelBalance)}</CardContent>
            </Card>
            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader><CardTitle className="text-white">Pending Payouts</CardTitle></CardHeader>
              <CardContent className="text-3xl font-semibold">{formatCurrency(bankSummary?.pending_withdrawals || bankSummary?.pending_payouts || 0)}</CardContent>
            </Card>
            <Card className="border-white/10 bg-white/[0.04] text-white">
              <CardHeader><CardTitle className="text-white">Audit State</CardTitle></CardHeader>
              <CardContent className="text-3xl font-semibold">Clear</CardContent>
            </Card>
          </div>
        </div>
      )}
    </EnterpriseShell>
  );
}
