import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BadgeCheck,
  BarChart3,
  Building2,
  CreditCard,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  Disc,
  FileVideo,
  Globe,
  Image as ImageIcon,
  Loader2,
  Plus,
  Radio,
  Play,
  RefreshCcw,
  Send,
  UploadCloud,
  Users,
  Wallet,
  Music2,
  Music,
  TrendingUp,
  Clock,
  Clock3,
  CircleDot,
  ArrowUpRight,
  ArrowDownRight,
  ReceiptText,
  ShieldCheck,
  CalendarClock,
  Link2,
  Fingerprint,
  Video,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from '../components/ui/sonner';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Textarea } from '../components/ui/textarea';
import { useAuth } from '../contexts/AuthContext';
import { StableResponsiveContainer } from '../components/StableResponsiveContainer';
import ReleaseTimelineTracker from '../components/ReleaseTimelineTracker';
import TaxComplianceModule from '../components/TaxComplianceModule';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { authAPI, bankAPI, complianceAPI, dashboardAPI, enterpriseAPI, releasesAPI, teamAPI, toolsAPI } from '../lib/api';
import { getEffectivePlan, hasBrandingAccess, isWhiteLabelArtistPortalUser } from '../lib/entitlements';
import { EnterpriseShell } from '../components/EnterpriseShell';
import { SUPPORT_CENTER_URL } from '../lib/support';
import { isManualReviewActive } from '../lib/manualReview';

const sectionMeta = {
  overview: {
    eyebrow: 'Overview',
    title: 'Dashboard',
    subtitle: 'Your enterprise home base for uploads, catalog work, team access, payouts, support, and release status.',
  },
  catalog: {
    eyebrow: 'Catalog',
    title: 'Catalog Manager',
    subtitle: 'A full view of the release library, built for serious day-to-day operations.',
  },
  qc: {
    eyebrow: 'QC Queue',
    title: 'White-Label QC Queue',
    subtitle: 'Review artist submissions inside this portal before they move into the main platform approval queue.',
  },
  vevo: {
    eyebrow: 'Video',
    title: 'TRB Video Network',
    subtitle: 'Submission intake for TRB-managed channels, 4K video delivery, thumbnail review, and paid processing.',
  },
  finance: {
    eyebrow: 'Finance',
    title: 'Financial Ledger',
    subtitle: 'Earnings, withdrawals, and receipts in one dark, readable ledger.',
  },
  'oac-request': {
    eyebrow: 'Tools',
    title: 'Tools',
    subtitle: 'Route YouTube official artist channel support and related requests straight into the review queue.',
  },
  team: {
    eyebrow: 'Team',
    title: 'Team & Seats',
    subtitle: 'Enterprise manages seats, artist access, and invite flow inside the private portal.',
  },
};

const queueTone = {
  'Processing': 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  'Live': 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  'Action Required': 'border-red-400/30 bg-red-400/10 text-red-200',
};

const dotTone = {
  'Processing': 'bg-amber-300 shadow-[0_0_10px_rgba(250,204,21,0.75)]',
  'Live': 'bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.8)]',
  'Action Required': 'bg-red-300 shadow-[0_0_10px_rgba(248,113,113,0.8)]',
};

const vevoSteps = [
  { id: 1, label: 'Metadata', description: 'Title, ISRC, artist' },
  { id: 2, label: 'Asset Upload', description: '4K video file' },
  { id: 3, label: 'Thumbnail / PR', description: '2400px asset' },
  { id: 4, label: 'Review & Pay', description: '$40 checkout' },
];

const enterpriseRoleTemplates = [
  {
    title: 'Owner',
    description: 'Full portal visibility for releases, finance, team seats, and brand settings.',
    access: ['Approvals', 'Finance', 'Brand'],
    tone: 'border-[#0070f3]/35 bg-[#0070f3]/10 text-[#9cc7ff]',
  },
  {
    title: 'A&R / Manager',
    description: 'Works the roster, starts releases, and keeps metadata moving before review.',
    access: ['Roster', 'Upload', 'Catalog'],
    tone: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  },
  {
    title: 'Finance',
    description: 'Reviews payouts, ledger activity, statements, and payment readiness.',
    access: ['Finance', 'Bank', 'Reports'],
    tone: 'border-amber-400/30 bg-amber-400/10 text-amber-100',
  },
  {
    title: 'Viewer',
    description: 'Read-only access for artists, partners, or external team members.',
    access: ['Catalog', 'Status', 'Awards'],
    tone: 'border-white/10 bg-white/[0.04] text-white/75',
  },
];

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function formatDate(value) {
  if (!value) return 'Unknown';
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return 'Unknown';
  }
}

function formatDateTime(value) {
  if (!value) return 'Unknown';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return 'Unknown';
  }
}

function normalizeText(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function deriveQueueStatus(release = {}) {
  const raw = String(release.status || release.moderation_status || '').toLowerCase();
  const review = String(release.vevo_channel_review_status || '').toLowerCase();
  const payment = String(release.video_distribution_payment_status || release.vevo_channel_payment_status || '').toLowerCase();

  if (raw.includes('reject') || raw.includes('action') || review === 'rejected' || payment === 'failed') return 'Action Required';
  if (
    raw === 'live' ||
    raw === 'approved' ||
    raw === 'distributed' ||
    raw === 'published' ||
    raw === 'exported' ||
    raw === 'store_accepted' ||
    raw === 'accepted' ||
    release.video_path ||
    payment === 'paid'
  ) return 'Live';
  if (raw === 'pending' || raw === 'processing' || raw === 'owner_review' || raw === 'draft' || review === 'pending' || payment === 'pending') return 'Processing';
  return 'Processing';
}

function getEnterpriseReleaseEditUrl(releaseId) {
  return `/enterprise/upload?releaseId=${encodeURIComponent(releaseId)}`;
}

function deriveAssetType(release = {}) {
  const isVideo = (release.distribution_mode || '').toLowerCase() === 'video' || Boolean(release.video_path || release.video_original_filename);
  return isVideo ? 'Video' : 'Audio';
}

function getSubmissionRows(releases = []) {
  return [...releases]
    .sort((a, b) => {
      const left = new Date(a.updated_at || a.created_at || 0).getTime();
      const right = new Date(b.updated_at || b.created_at || 0).getTime();
      return right - left;
    })
    .slice(0, 5)
    .map((release) => ({
      id: release.id,
      title: release.title || 'Untitled Release',
      artist: Array.isArray(release.primary_artists) && release.primary_artists.length
        ? release.primary_artists.join(', ')
        : release.assigned_artist_name || release.label_name || 'Unknown Artist',
      assetType: deriveAssetType(release),
      submittedAt: formatDate(release.submitted_at || release.updated_at || release.created_at),
      status: deriveQueueStatus(release),
    }));
}

function buildLedgerRows(bankSummary = {}) {
  const transactions = Array.isArray(bankSummary.transactions) ? bankSummary.transactions : [];
  const withdrawals = Array.isArray(bankSummary.withdrawals) ? bankSummary.withdrawals : [];
  const txRows = transactions.map((item) => ({
    id: item.id,
    kind: 'Transaction',
    label: item.release_title || item.description || item.purpose || 'Platform Transaction',
    amount: Number(item.amount_total ?? item.amount ?? item.net_amount ?? 0),
    status: normalizeText(item.payment_status || item.status || 'posted'),
    date: item.created_at || item.updated_at,
  }));
  const withdrawalRows = withdrawals.map((item) => ({
    id: `withdrawal-${item.id}`,
    kind: 'Withdrawal',
    label: item.method || item.payout_method || 'Payout',
    amount: Number(item.amount || 0) * -1,
    status: normalizeText(item.status || 'pending'),
    date: item.created_at || item.updated_at,
  }));
  return [...txRows, ...withdrawalRows]
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
    .slice(0, 8);
}

function GlowingStatus({ status }) {
  return (
    <span className={queueTone[status] || queueTone.Processing}>
      <span className="inline-flex items-center gap-2">
        <span className={cn('h-2.5 w-2.5 rounded-full', dotTone[status] || dotTone.Processing)} />
        <span>{status}</span>
      </span>
    </span>
  );
}

function SectionHeader({ eyebrow, title, body, action }) {
  return (
    <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-3xl">
        <p className="text-[11px] uppercase tracking-[0.36em] text-[#66a8ff]">{eyebrow}</p>
        <h2 className="mt-2 font-unbounded text-2xl text-white sm:text-3xl">{title}</h2>
        <p className="mt-3 text-sm leading-6 text-white/62">{body}</p>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-3">{action}</div> : null}
    </div>
  );
}

function MetricCard({ label, value, helper, icon: Icon, tone = 'text-white' }) {
  return (
    <Card className="overflow-hidden rounded-md border-white/10 bg-[#0b0d12] text-white shadow-none">
      <div className="h-px bg-gradient-to-r from-[#0070f3]/70 via-white/15 to-transparent" />
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-white/60">
          {Icon ? <Icon className={cn('h-4 w-4', tone)} /> : null}
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex items-end justify-between gap-4">
        <div>
          <div className="text-3xl font-semibold text-white">{value}</div>
          <p className="mt-2 text-sm leading-6 text-white/55">{helper}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function PortalPanel({ children, className = '' }) {
  return (
    <div className={cn('overflow-hidden rounded-md border border-white/10 bg-[#0b0d12] shadow-none', className)}>
      {children}
    </div>
  );
}

function VevoSubmissionModal({
  open,
  onOpenChange,
  step,
  setStep,
  form,
  setForm,
  submitting,
  onSubmit,
}) {
  const currentStep = vevoSteps[step - 1] || vevoSteps[0];

  const updateField = (field) => (event) => {
    const value = event.target?.type === 'file' ? event.target.files?.[0] || null : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
  };

  const stepComplete = useMemo(() => {
    return {
      1: Boolean(form.title.trim() && form.isrc.trim() && form.artist.trim()),
      2: Boolean(form.videoFile),
      3: Boolean(form.thumbnailFile),
      4: Boolean(form.title.trim() && form.artist.trim()),
    };
  }, [form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl border-white/10 bg-surface p-0 text-white">
        <div className="border-b border-white/10 px-6 py-5">
          <DialogHeader className="space-y-3 text-left">
            <div>
              <p className="text-[11px] uppercase tracking-[0.36em] text-[#66a8ff]">New Submission</p>
              <DialogTitle className="mt-2 font-unbounded text-2xl text-white">TRB Video Intake</DialogTitle>
            </div>
            <p className="max-w-3xl text-sm leading-6 text-white/60">
              Walk through the same professional submission path every other upload uses, but with a video-first review layer for TRB channel processing.
            </p>
          </DialogHeader>
        </div>

        <div className="grid gap-0 lg:grid-cols-[280px_1fr]">
          <div className="border-b border-white/10 bg-black/70 px-6 py-6 lg:border-b-0 lg:border-r">
            <div className="space-y-3">
              {vevoSteps.map((item, index) => {
                const active = step === item.id;
                const complete = stepComplete[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStep(item.id)}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left transition-colors',
                      active
                        ? 'border-white/15 bg-white/10'
                        : 'border-white/[0.06] bg-white/[0.03] hover:border-white/10 hover:bg-white/[0.06]',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                        active ? 'border-white/20 bg-[#0070f3] text-white' : 'border-white/10 bg-black/70 text-white/70',
                      )}
                    >
                      {complete && !active ? '✓' : index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold uppercase tracking-[0.16em] text-white">{item.label}</span>
                      <span className="mt-1 block text-xs uppercase tracking-[0.2em] text-white/45">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="max-h-[calc(100vh-160px)] overflow-y-auto px-6 py-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Step {currentStep.id}</p>
                <h3 className="mt-1 font-unbounded text-xl text-white">{currentStep.label}</h3>
              </div>
              <Badge className="border-white/10 bg-white/[0.05] text-white/70">
                <CircleDot className="mr-2 h-3.5 w-3.5" />
                {currentStep.description}
              </Badge>
            </div>

            {step === 1 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Title</Label>
                  <Input
                    value={form.title}
                    onChange={updateField('title')}
                    placeholder="Midnight Session"
                    className="mt-2 border-white/10 bg-black/70 text-white placeholder:text-white/30"
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">ISRC</Label>
                  <Input
                    value={form.isrc}
                    onChange={updateField('isrc')}
                    placeholder="US-TRB-26-00041"
                    className="mt-2 border-white/10 bg-black/70 text-white placeholder:text-white/30"
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Artist</Label>
                  <Input
                    value={form.artist}
                    onChange={updateField('artist')}
                    placeholder="The Record Base Collective"
                    className="mt-2 border-white/10 bg-black/70 text-white placeholder:text-white/30"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">TRB or YouTube Channel Reference</Label>
                  <Input
                    value={form.channelReference}
                    onChange={updateField('channelReference')}
                    placeholder="Optional: approved channel ID or topic link"
                    className="mt-2 border-white/10 bg-black/70 text-white placeholder:text-white/30"
                  />
                  <p className="mt-2 text-xs leading-5 text-white/45">
                    If you are using an approved channel, drop the ID or URL here. If not, the request stays queued for review.
                  </p>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="rounded-3xl border border-dashed border-white/12 bg-black/60 p-5">
                  <p className="text-xs uppercase tracking-[0.25em] text-white/55">4K Video File</p>
                  <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 text-left transition hover:bg-white/[0.08]">
                    <div>
                      <p className="text-sm font-medium text-white">Choose your 4K master</p>
                      <p className="mt-1 text-xs text-white/45">
                        Accepted: .MOV or .MP4, best results at 3840x2160.
                      </p>
                    </div>
                    <span className="rounded-full border border-white/10 bg-black/70 px-4 py-2 text-xs uppercase tracking-[0.2em] text-white/80">
                      {form.videoFile ? form.videoFile.name : 'Browse'}
                    </span>
                    <input type="file" accept="video/*,.mov,.mp4" className="hidden" onChange={updateField('videoFile')} />
                  </label>
                </div>
                <div className="rounded-3xl border border-white/10 bg-black/60 p-5">
                  <p className="text-xs uppercase tracking-[0.25em] text-white/55">Delivery Notes</p>
                  <ul className="mt-4 space-y-2 text-sm leading-6 text-white/65">
                    <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0070f3]" /> The enterprise intake flow keeps metadata, assets, and approvals inside this portal.</li>
                    <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0070f3]" /> If you already have a draft, you can come back here and continue later.</li>
                    <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0070f3]" /> The final review step keeps the submission inside the enterprise workflow.</li>
                  </ul>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="rounded-3xl border border-dashed border-white/12 bg-black/60 p-5">
                  <p className="text-xs uppercase tracking-[0.25em] text-white/55">Thumbnail / PR Photo</p>
                  <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 text-left transition hover:bg-white/[0.08]">
                    <div>
                      <p className="text-sm font-medium text-white">Upload the 2400px asset</p>
                      <p className="mt-1 text-xs text-white/45">
                        A square press photo or thumbnail that meets the high-res requirement.
                      </p>
                    </div>
                    <span className="rounded-full border border-white/10 bg-black/70 px-4 py-2 text-xs uppercase tracking-[0.2em] text-white/80">
                      {form.thumbnailFile ? form.thumbnailFile.name : 'Browse'}
                    </span>
                    <input type="file" accept="image/*" className="hidden" onChange={updateField('thumbnailFile')} />
                  </label>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-3xl border border-white/10 bg-black/60 p-5">
                    <p className="text-xs uppercase tracking-[0.25em] text-white/55">Requirement</p>
                    <p className="mt-3 text-sm leading-6 text-white/65">
                      2400px is the cleanest target for TRB channel and PR reuse, especially if the image might later be reused across partners.
                    </p>
                  </div>
                  <div className="rounded-3xl border border-white/10 bg-black/60 p-5">
                    <p className="text-xs uppercase tracking-[0.25em] text-white/55">Quick Status</p>
                    <p className="mt-3 text-sm leading-6 text-white/65">
                      {form.thumbnailFile ? 'Asset selected and ready for review.' : 'No thumbnail selected yet.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                  <div className="rounded-3xl border border-white/10 bg-black/60 p-5">
                    <p className="text-xs uppercase tracking-[0.25em] text-white/55">Review Summary</p>
                    <div className="mt-4 space-y-3 text-sm text-white/70">
                      <p><span className="text-white/50 uppercase tracking-[0.2em]">Title</span><br />{form.title || 'Untitled'}</p>
                      <p><span className="text-white/50 uppercase tracking-[0.2em]">ISRC</span><br />{form.isrc || 'Not entered'}</p>
                      <p><span className="text-white/50 uppercase tracking-[0.2em]">Artist</span><br />{form.artist || 'Not entered'}</p>
                      <p><span className="text-white/50 uppercase tracking-[0.2em]">Video</span><br />{form.videoFile?.name || 'Missing video file'}</p>
                      <p><span className="text-white/50 uppercase tracking-[0.2em]">Thumbnail / PR</span><br />{form.thumbnailFile?.name || 'Missing thumbnail asset'}</p>
                      <p><span className="text-white/50 uppercase tracking-[0.2em]">Channel Reference</span><br />{form.channelReference || 'No channel reference provided'}</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.12),rgba(0,0,0,0.95)_65%)] p-5">
                      <p className="text-xs uppercase tracking-[0.25em] text-white/55">Fee</p>
                      <p className="mt-3 font-unbounded text-4xl text-white">$40</p>
                      <p className="mt-3 text-sm leading-6 text-white/60">
                        This opens the standard upload process and hands the request into the CAO review path.
                      </p>
                    </div>
                    <div className="rounded-3xl border border-white/10 bg-black/60 p-5">
                      <p className="text-xs uppercase tracking-[0.25em] text-white/55">What Happens Next</p>
                      <ul className="mt-3 space-y-2 text-sm leading-6 text-white/65">
                        <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-300" /> The submission draft is saved.</li>
                        <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-300" /> The enterprise upload flow opens for the final handoff.</li>
                        <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-300" /> CAO review and payment stay inside the enterprise workflow.</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-white/10 px-6 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs uppercase tracking-[0.28em] text-white/45">
              {step} / {vevoSteps.length}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(Math.max(1, step - 1))}
                disabled={step === 1}
                className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]"
              >
                Back
              </Button>
              {step < 4 ? (
                <Button
                  type="button"
                  onClick={() => setStep(Math.min(4, step + 1))}
                  className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                >
                  Continue
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={onSubmit}
                  disabled={submitting}
                  className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving
                    </>
                  ) : (
                    <>
                      <UploadCloud className="mr-2 h-4 w-4" />
                      Review &amp; Pay
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function EnterpriseDashboard({ section = 'overview' }) {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const manualReviewLocked = isManualReviewActive(user);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [bankSummary, setBankSummary] = useState(null);
  const [releases, setReleases] = useState([]);
  const [catalogArtistGroups, setCatalogArtistGroups] = useState([]);
  const [teamData, setTeamData] = useState({ members: [], invites: [] });
  const [error, setError] = useState('');
  const [labelName, setLabelName] = useState(user?.label_name || '');
  const [labelSaving, setLabelSaving] = useState(false);
  const [labelFeedback, setLabelFeedback] = useState('');
  const [complianceFile, setComplianceFile] = useState(null);
  const [complianceSaving, setComplianceSaving] = useState(false);
  const [complianceFeedback, setComplianceFeedback] = useState('');
  const [vevoModalOpen, setVevoModalOpen] = useState(false);
  const [vevoModalStep, setVevoModalStep] = useState(1);
  const [vevoSubmitting, setVevoSubmitting] = useState(false);
  const [vevoForm, setVevoForm] = useState({
    title: '',
    isrc: '',
    artist: '',
    channelReference: '',
    videoFile: null,
    thumbnailFile: null,
  });
  const [oacForm, setOacForm] = useState({
    releaseId: '',
    channelId: '',
    topicLink: '',
    details: '',
  });
  const [oacSubmitting, setOacSubmitting] = useState(false);
  const [oacMessage, setOacMessage] = useState('');
  const [ownerApprovingId, setOwnerApprovingId] = useState('');

  const currentSection = sectionMeta[section] ? section : 'overview';
  const portalLabelName = user?.label_name || user?.artist_name || 'Enterprise Portal';
  const welcomeName = user?.artist_name || user?.name || portalLabelName;
  const artistPortalUser = isWhiteLabelArtistPortalUser(user);

  const loadData = async (showLoading = false) => {
    if (showLoading) {
      setLoading(true);
    }
    setError('');
    try {
      const statsPromise = dashboardAPI.getStats(true)
        .then(({ data }) => {
          setStats(data || null);
          return true;
        })
        .catch((err) => {
          console.error('Failed to load enterprise stats:', err);
          return false;
        });
      const bankPromise = bankAPI.getSummary()
        .then(({ data }) => {
          setBankSummary(data || null);
          return true;
        })
        .catch((err) => {
          console.error('Failed to load enterprise bank summary:', err);
          return false;
        });
      const releasePromise = enterpriseAPI.getCatalog()
        .then(({ data }) => {
          setReleases(Array.isArray(data?.items) ? data.items : []);
          setCatalogArtistGroups(Array.isArray(data?.artist_groups) ? data.artist_groups : []);
          return true;
        })
        .catch((err) => {
          console.error('Failed to load enterprise catalog:', err);
          setReleases([]);
          setCatalogArtistGroups([]);
          return false;
        });
      const teamPromise = teamAPI.get()
        .then(({ data }) => {
          setTeamData(data || { members: [], invites: [] });
          return true;
        })
        .catch((err) => {
          console.error('Failed to load enterprise team data:', err);
          setTeamData({ members: [], invites: [] });
          return false;
        });

      if (showLoading) {
        await Promise.race([
          statsPromise,
          bankPromise,
          releasePromise,
          teamPromise,
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
      }

      await Promise.allSettled([statsPromise, bankPromise, releasePromise, teamPromise]);
    } catch (err) {
      console.error('Failed to load enterprise dashboard:', err);
      setError('The portal data could not be loaded right now.');
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData(true);
    const refreshTimer = window.setInterval(() => {
      loadData(false);
    }, 20000);

    return () => window.clearInterval(refreshTimer);
  }, []);

  useEffect(() => {
    if (!location.state?.successMessage) return;
    toast.success(location.state.successMessage);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  useEffect(() => {
    setLabelName(user?.label_name || '');
  }, [user?.label_name]);

  useEffect(() => {
    if (!oacMessage) return undefined;
    const timer = window.setTimeout(() => setOacMessage(''), 5000);
    return () => window.clearTimeout(timer);
  }, [oacMessage]);

  useEffect(() => {
    if (!vevoModalOpen) {
      setVevoModalStep(1);
    }
  }, [vevoModalOpen]);

  const recentSubmissions = useMemo(() => getSubmissionRows(releases), [releases]);

  const chartData = useMemo(() => {
    const data = Array.isArray(stats?.earnings_data) ? stats.earnings_data.slice(-30) : [];
    if (data.length) return data;
    return Array.from({ length: 30 }, (_, index) => ({
      label: `Day ${index + 1}`,
      earnings: 0,
    }));
  }, [stats]);
  const streamActivityData = useMemo(
    () => (Array.isArray(stats?.stream_activity_data) ? stats.stream_activity_data.slice(-30) : []),
    [stats]
  );

  const totalRevenue = Number(stats?.total_earnings ?? stats?.total_revenue ?? bankSummary?.net_income ?? bankSummary?.bank_balance ?? 0);
  const totalTracks = releases.reduce((sum, release) => sum + Number(release?.tracks?.length || 0), 0);
  const totalVideos = releases.filter((release) => (release.distribution_mode || '').toLowerCase() === 'video' || release.video_path).length;
  const liveAssets = totalTracks + totalVideos;
  const verifiedBadge = user?.vevo_verified || stats?.video_distribution_enabled || stats?.vevo_verified
    ? 'TRB Video Certified'
    : 'TRB Video Pending';
  const artistVerificationBadge = user?.vevo_verified || stats?.video_distribution_enabled || stats?.vevo_verified
    ? 'Certified'
    : 'Pending';

  const releaseQueueCount = recentSubmissions.length;
  const activeMembers = Array.isArray(teamData.members) ? teamData.members.length : 0;
  const pendingInvites = Array.isArray(teamData.invites) ? teamData.invites.length : 0;
  const teamSeatCap = Number(user?.team_seat_limit || user?.seat_limit || user?.max_team_seats || 0);
  const canOwnerQcReleases = ['label_owner', 'label_manager', 'owner', 'admin', 'qc_officer'].includes(user?.role);
  const canManageLabelBranding = hasBrandingAccess(user);
  const hasW9 = (user?.compliance_status || (user?.w9_verified ? 'VERIFIED' : 'PENDING')).toUpperCase() === 'VERIFIED';
  const effectivePlan = getEffectivePlan(user);
  const nextUnlocks = {
    artist: ['All-store delivery with Musician', 'Roster slots with Musician Pro', 'Custom branding with Label'],
    musician: ['Roster slots with Musician Pro', 'Custom label branding with Musician Pro', 'Unlimited artists with Label'],
    musician_pro: ['Unlimited artists with Label', 'API ingestion with API Portal', 'Enterprise onboarding support'],
    label: ['Enterprise onboarding support', 'Priority release handling', 'Larger roster support'],
    api_portal: ['Enterprise onboarding support', 'Private portal support', 'Dedicated queue'],
    enterprise: ['Enterprise onboarding support', 'Priority release handling', 'Larger roster support'],
  };

  const mainStatCards = [
    {
      label: 'Total Releases',
      value: stats?.total_releases || 0,
      icon: Music,
      color: 'text-[#0070f3]',
      bgColor: 'bg-[#0070f3]/20',
    },
    {
      label: 'Total Streams',
      value: (stats?.total_streams || 0).toLocaleString(),
      icon: Play,
      color: 'text-emerald-400',
      bgColor: 'bg-emerald-500/20',
    },
    {
      label: 'Total Earnings',
      value: `$${(stats?.total_earnings || stats?.total_revenue || 0).toFixed(2)}`,
      icon: DollarSign,
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/20',
    },
    {
      label: 'Pending Releases',
      value: stats?.pending_releases || 0,
      icon: Clock,
      color: 'text-purple-400',
      bgColor: 'bg-purple-500/20',
    },
    ...(!artistPortalUser && teamData?.members?.length ? [{
      label: 'Roster Artists',
      value: stats?.roster_total || 0,
      icon: Users,
      color: 'text-cyan-300',
      bgColor: 'bg-cyan-500/20',
    }] : []),
    ...(!artistPortalUser && (['manager', 'label', 'enterprise'].includes(effectivePlan)) ? [{
      label: 'Owner Review',
      value: ownerQcReleases.length,
      icon: ShieldCheck,
      color: 'text-orange-300',
      bgColor: 'bg-orange-500/20',
    }] : []),
  ];

  const commandCenterSummary = [
    {
      label: 'Upcoming Releases',
      value: releases.filter((release) => release.release_date && new Date(release.release_date) > new Date()).length,
      icon: CalendarClock,
      tone: 'text-cyan-300 bg-cyan-500/15',
    },
    {
      label: 'Action Needed',
      value: releases.filter((release) => ['draft', 'owner_review', 'rejected', 'store_rejected'].includes(release.status)).length,
      icon: AlertTriangle,
      tone: 'text-amber-300 bg-amber-500/15',
    },
    {
      label: 'Share-Ready Links',
      value: releases.filter((release) => release.smart_link_url).length,
      icon: Link2,
      tone: 'text-[#66a8ff] bg-[#0070f3]/15',
    },
  ];
  const whiteLabelReadiness = [
    {
      label: 'Brand Layer',
      value: portalLabelName,
      helper: canManageLabelBranding ? 'Portal identity and public profile controls are available.' : 'Brand controls unlock on the right enterprise plan.',
      icon: Building2,
      tone: 'text-[#66a8ff] bg-[#0070f3]/15',
    },
    {
      label: 'Compliance',
      value: hasW9 ? 'Verified' : 'Needs W-9',
      helper: hasW9 ? 'Payout readiness is active for this workspace.' : 'Upload tax details before high-volume payouts.',
      icon: hasW9 ? ShieldCheck : Clock,
      tone: hasW9 ? 'text-emerald-300 bg-emerald-500/15' : 'text-amber-300 bg-amber-500/15',
    },
    {
      label: 'Seat Matrix',
      value: `${activeMembers}/${teamSeatCap || 'Unset'}`,
      helper: `${pendingInvites} pending invite${pendingInvites === 1 ? '' : 's'} across admins and roster seats.`,
      icon: Users,
      tone: 'text-white bg-white/10',
    },
  ];
  const operationsRail = [
    { label: 'Release Intake', value: `${releaseQueueCount} queued`, icon: UploadCloud },
    { label: 'Catalog Assets', value: `${liveAssets} live`, icon: Disc },
    ...(!artistPortalUser ? [{ label: 'TRB Video', value: verifiedBadge.replace('TRB Video ', ''), icon: Video }] : []),
    { label: 'Wallet Ready', value: formatMoney(stats?.wallet_balance ?? bankSummary?.wallet_balance ?? bankSummary?.bank_balance ?? 0), icon: Wallet },
  ];

  const sortedReleases = [...releases].sort((left, right) => new Date(right.created_at || 0) - new Date(left.created_at || 0));
  const commandCenterItems = sortedReleases
    .filter((release) => release.status !== 'deleted')
    .slice(0, 4)
    .map((release) => {
      const releaseDate = release.release_date ? new Date(release.release_date) : null;
      const isUpcoming = releaseDate && !Number.isNaN(releaseDate.getTime()) && releaseDate > new Date();
      const isTakenDown = release.status === 'takedown_completed';
      const isBlocked = ['rejected', 'store_rejected', 'takedown_requested'].includes(release.status);
      const needsAction = release.status === 'draft' || release.status === 'owner_review' || isBlocked;
      return {
        ...release,
        badge: isTakenDown ? 'Taken Down' : isBlocked ? 'Needs Fix' : isUpcoming ? 'Scheduled' : needsAction ? 'Action Needed' : 'In Motion',
        badgeClass: isTakenDown
          ? 'text-red-300 border-red-500/30 bg-red-500/10'
          : isBlocked
          ? 'text-red-300 border-red-500/30 bg-red-500/10'
          : isUpcoming
          ? 'text-cyan-200 border-cyan-500/30 bg-cyan-500/10'
          : needsAction
          ? 'text-amber-200 border-amber-500/30 bg-amber-500/10'
          : 'text-emerald-200 border-emerald-500/30 bg-emerald-500/10',
        helper: isTakenDown
          ? 'This release has been taken down from stores and remains saved in your catalog history.'
          : isBlocked
          ? (release.store_rejection_reason || release.rejection_reason || 'Review this release before delivery can continue.')
          : release.status === 'draft'
          ? 'Finish assets and submit when you are ready.'
          : release.status === 'owner_review'
          ? 'Waiting on owner or manager approval before platform review.'
          : isUpcoming
          ? `Scheduled for ${releaseDate.toLocaleDateString()}`
          : 'Share your link, monitor delivery, and keep campaign momentum going.',
      };
    });

  const fingerprintRelease = [...sortedReleases].find((release) => release?.upc || release?.isrc || (release?.tracks || []).some((track) => track?.isrc))
    || sortedReleases[0]
    || null;
  const fingerprintTrack = fingerprintRelease?.tracks?.find((track) => track?.isrc) || fingerprintRelease?.tracks?.[0] || null;
  const displayIsrc = fingerprintTrack?.isrc || fingerprintRelease?.isrc || 'Not set yet';
  const displayUpc = fingerprintRelease?.upc || 'Not set yet';

  const ledgerRows = useMemo(() => buildLedgerRows(bankSummary || {}), [bankSummary]);
  const videoReleases = useMemo(
    () => [...releases]
      .filter((release) => (release.distribution_mode || '').toLowerCase() === 'video' || release.video_path || release.vevo_channel_action)
      .sort((a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime())
      .slice(0, 6),
    [releases],
  );

  const releaseOptions = useMemo(
    () => [...releases].sort((a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()),
    [releases],
  );
  const ownerQcReleases = useMemo(
    () => releaseOptions.filter((release) => release.status === 'owner_review' && release.owner_approval_required),
    [releaseOptions],
  );
  const ownerQcPreviewReleases = useMemo(() => ownerQcReleases.slice(0, 4), [ownerQcReleases]);
  const timelineReleases = useMemo(
    () => releaseOptions
      .filter((release) => release.status !== 'deleted')
      .slice(0, 3),
    [releaseOptions],
  );
  const groupedCatalogArtists = useMemo(() => {
    if (Array.isArray(catalogArtistGroups) && catalogArtistGroups.length > 0) {
      return [...catalogArtistGroups].map((group) => ({
        ...group,
        releases: [...(group.releases || [])].sort((a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime()),
      }));
    }

    const groups = {};
    releaseOptions.forEach((release) => {
      const candidateNames = Array.isArray(release.primary_artists) && release.primary_artists.length
        ? release.primary_artists
        : [release.assigned_artist_name || release.label_name || 'Unassigned Artist'];
      const seenNames = new Set();
      candidateNames.forEach((rawName) => {
        const artistName = String(rawName || '').trim() || 'Unassigned Artist';
        const marker = artistName.toLowerCase();
        if (seenNames.has(marker)) {
          return;
        }
        seenNames.add(marker);
        if (!groups[artistName]) {
          groups[artistName] = {
            artist_name: artistName,
            release_count: 0,
            track_count: 0,
            releases: [],
          };
        }
        groups[artistName].release_count += 1;
        groups[artistName].track_count += Number(release?.tracks?.length || 0);
        groups[artistName].releases.push(release);
      });
    });

    return Object.values(groups).sort((left, right) => {
      if (right.release_count !== left.release_count) {
        return right.release_count - left.release_count;
      }
      return left.artist_name.localeCompare(right.artist_name);
    });
  }, [catalogArtistGroups, releaseOptions]);

  const teamPreview = useMemo(
    () => [...(teamData.members || [])].slice(0, 5),
    [teamData],
  );
  const artistSeatMembers = useMemo(
    () => (teamData.members || []).filter((member) => (member.role || '').toLowerCase() === 'artist').length,
    [teamData],
  );
  const adminSeatMembers = useMemo(
    () => (teamData.members || []).filter((member) => (member.role || '').toLowerCase() === 'label_manager').length,
    [teamData],
  );

  const sectionTitle = artistPortalUser && currentSection === 'overview' ? 'Dashboard' : sectionMeta[currentSection].title;
  const sectionSubtitle = artistPortalUser && currentSection === 'overview'
    ? 'Your artist workspace for uploads, release status, catalog tools, earnings, awards, and support.'
    : sectionMeta[currentSection].subtitle;
  const sectionEyebrow = sectionMeta[currentSection].eyebrow;

  const handleVevoSubmit = async () => {
    if (!vevoForm.title.trim() || !vevoForm.isrc.trim() || !vevoForm.artist.trim()) {
      toast.error('Title, ISRC, and artist are required.');
      return;
    }
    if (!vevoForm.videoFile) {
      toast.error('Choose the 4K video file first.');
      return;
    }
    if (!vevoForm.thumbnailFile) {
      toast.error('Choose the thumbnail or PR photo first.');
      return;
    }

    setVevoSubmitting(true);
    try {
      window.sessionStorage.setItem(
        'portal.vevoSubmissionDraft',
        JSON.stringify({
          title: vevoForm.title.trim(),
          isrc: vevoForm.isrc.trim(),
          artist: vevoForm.artist.trim(),
          channelReference: vevoForm.channelReference.trim(),
          createdAt: new Date().toISOString(),
        }),
      );
      toast.success('Submission saved. Opening the enterprise upload flow.');
      setVevoModalOpen(false);
      navigate('/enterprise/upload?mode=video');
    } finally {
      setVevoSubmitting(false);
    }
  };

  const handleOacSubmit = async () => {
    if (manualReviewLocked) {
      toast.error('Your account is under manual review. Tool requests are paused until the review is cleared.');
      return;
    }
    if (!oacForm.releaseId) {
      toast.error('Choose a release first.');
      return;
    }
    if (!oacForm.channelId.trim() || !oacForm.topicLink.trim()) {
      toast.error('Channel ID and topic link are required.');
      return;
    }

    setOacSubmitting(true);
    setOacMessage('');
    try {
      await toolsAPI.youtubeOacRequest(oacForm.channelId.trim(), oacForm.topicLink.trim(), oacForm.releaseId);
      setOacMessage('OAC request submitted. The admin queue has been notified.');
      setOacForm({ releaseId: oacForm.releaseId, channelId: '', topicLink: '', details: '' });
      toast.success('OAC request sent.');
    } catch (err) {
      console.error('Failed to send OAC request:', err);
      toast.error(err.response?.data?.detail || 'Could not send the OAC request.');
    } finally {
      setOacSubmitting(false);
    }
  };

  const handleOwnerApprove = async (releaseId) => {
    setOwnerApprovingId(releaseId);
    try {
      const { data } = await releasesAPI.ownerApprove(releaseId);
      toast.success(data?.message || 'Release approved for TRB platform review.');
      await loadData(false);
    } catch (err) {
      console.error('Failed to approve release for platform review:', err);
      toast.error(err.response?.data?.detail || 'Unable to move this release into TRB review.');
    } finally {
      setOwnerApprovingId('');
    }
  };

  const handleSaveLabelName = async (event) => {
    event.preventDefault();
    if (!labelName.trim()) return;

    setLabelSaving(true);
    setLabelFeedback('');
    if (manualReviewLocked) {
      setLabelSaving(false);
      setLabelFeedback('Label and profile details are locked while manual review is active.');
      return;
    }
    try {
      await authAPI.updateProfile({ label_name: labelName.trim() });
      await refreshUser();
      setLabelFeedback('Label name updated successfully.');
    } catch (err) {
      setLabelFeedback(err.response?.data?.detail || 'Failed to update label name.');
    } finally {
      setLabelSaving(false);
    }
  };

  const renderOwnerQcRows = (rows, { compact = false } = {}) => (
    <div className="divide-y divide-white/10">
      {rows.length === 0 ? (
        <div className="px-6 py-10 text-sm text-white/55">
          No submissions are waiting on label QC right now.
        </div>
      ) : rows.map((release) => (
        <div key={release.id} className="grid gap-4 px-6 py-5 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="rounded-md border-amber-400/25 bg-amber-400/10 text-amber-200">Owner QC</Badge>
              <Badge className="rounded-md border-white/10 bg-white/[0.04] text-white/55">
                {deriveAssetType(release)}
              </Badge>
              {!compact && release.team_id ? (
                <Badge className="rounded-md border-white/10 bg-white/[0.04] text-white/45">
                  Team {String(release.team_id).slice(0, 8)}
                </Badge>
              ) : null}
            </div>
            <p className="mt-3 truncate text-lg font-semibold text-white">{release.title || 'Untitled Release'}</p>
            <p className="mt-1 text-sm text-white/50">
              {(release.primary_artists || []).join(', ') || release.assigned_artist_name || 'Unassigned artist'}
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.18em] text-white/35">
              Submitted {formatDate(release.submitted_at || release.updated_at || release.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <Button asChild variant="outline" className="rounded-md border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <Link to={getEnterpriseReleaseEditUrl(release.id)}>
                <Music2 className="mr-2 h-4 w-4" />
                Open QC
              </Link>
            </Button>
            <Button
              type="button"
              onClick={() => handleOwnerApprove(release.id)}
              disabled={manualReviewLocked || ownerApprovingId === release.id}
              className="rounded-md bg-[#0070f3] text-white hover:bg-[#328bf6]"
              data-testid={`enterprise-owner-approve-${release.id}`}
            >
              {ownerApprovingId === release.id ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-2 h-4 w-4" />
              )}
              Approve to Main Queue
            </Button>
          </div>
        </div>
      ))}
    </div>
  );

  const qcContent = (
    <div className="space-y-6">
      {!canOwnerQcReleases ? (
        <PortalPanel>
          <div className="p-8">
            <Badge className="rounded-md border-amber-400/25 bg-amber-400/10 text-amber-200">Owner/admin only</Badge>
            <h2 className="mt-4 font-unbounded text-2xl text-white">QC Queue access is limited</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">
              Only the white-label owner, managers, and approved operators can review submissions before they move into the main platform approval queue.
            </p>
          </div>
        </PortalPanel>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <MetricCard label="Waiting on QC" value={String(ownerQcReleases.length)} helper="Artist submissions parked in owner review." icon={ShieldCheck} tone="text-amber-300" />
            <MetricCard label="Next Step" value="Main Queue" helper="Approved releases move into platform review." icon={CheckCircle2} tone="text-emerald-300" />
            <MetricCard label="Scope" value={portalLabelName} helper="This queue follows the current portal/team scope." icon={Building2} tone="text-[#66a8ff]" />
          </div>

          <PortalPanel>
            <div className="grid gap-0 xl:grid-cols-[0.42fr_1fr]">
              <div className="border-b border-white/10 bg-[#090b10] px-6 py-5 xl:border-b-0 xl:border-r">
                <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">White-Label Admin</p>
                <h3 className="mt-2 font-unbounded text-xl text-white">Owner QC Queue</h3>
                <p className="mt-3 text-sm leading-6 text-white/58">
                  Review each submission, open the release if metadata or files need a closer look, then approve it into the main platform queue.
                </p>
                <Button asChild className="mt-5 rounded-md bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  <Link to="/enterprise/upload">
                    <UploadCloud className="mr-2 h-4 w-4" />
                    Upload New Release
                  </Link>
                </Button>
              </div>
              {renderOwnerQcRows(ownerQcReleases)}
            </div>
          </PortalPanel>
        </>
      )}
    </div>
  );

  const handleComplianceUpload = async (event) => {
    event.preventDefault();
    if (!complianceFile) return;
    if (manualReviewLocked) {
      setComplianceFeedback('Tax and identity documents are locked while manual review is active. Contact support with anything the review team requested.');
      return;
    }

    setComplianceSaving(true);
    setComplianceFeedback('');
    try {
      await complianceAPI.upload(complianceFile);
      await refreshUser();
      setComplianceFile(null);
      setComplianceFeedback('Compliance document uploaded and queued for verification.');
    } catch (err) {
      setComplianceFeedback(err.response?.data?.detail || 'Failed to upload compliance document.');
    } finally {
      setComplianceSaving(false);
    }
  };

  const overviewContent = (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="overflow-hidden rounded-md border border-white/10 bg-[#08090c]"
      >
        <div className={cn('grid gap-0', !artistPortalUser && 'lg:grid-cols-[1.1fr_0.9fr]')}>
          <div className={cn('relative min-h-[360px] overflow-hidden border-white/10 p-6 sm:p-7', !artistPortalUser && 'border-b lg:border-b-0 lg:border-r')}>
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_18%,rgba(0,112,243,0.28),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.08),transparent_32%)]" />
            <div className="absolute inset-x-0 bottom-0 h-32 bg-[linear-gradient(180deg,transparent,rgba(0,0,0,0.74))]" />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="rounded-md border-[#0070f3]/35 bg-[#0070f3]/15 text-[#9cc7ff]">
                  <Sparkles className="mr-2 h-3.5 w-3.5" />
                  {artistPortalUser ? 'Artist workspace' : 'Portal command'}
                </Badge>
                {!artistPortalUser && <Badge className="rounded-md border-white/10 bg-white/[0.045] text-white/65">Enterprise tools</Badge>}
              </div>
              <h2 className="mt-5 max-w-3xl font-unbounded text-2xl font-semibold leading-tight text-white sm:text-4xl">
                {artistPortalUser ? `Welcome to ${portalLabelName}.` : `${portalLabelName} portal command.`}
              </h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-white/68 sm:text-base">
                {artistPortalUser
                  ? `Welcome back, ${welcomeName}. Upload music, track release progress, manage your catalog tools, and view your artist activity inside this portal.`
                  : `Welcome back, ${welcomeName}. This portal keeps your label-facing experience branded while your team manages releases, seats, video intake, finance, compliance, and support.`}
              </p>
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                <Button asChild={!manualReviewLocked} disabled={manualReviewLocked} data-testid="enterprise-overview-upload-music" className={manualReviewLocked ? 'cursor-not-allowed rounded-md bg-white/10 text-gray-400 hover:bg-white/10' : 'rounded-md bg-[#0070f3] text-white shadow-[0_0_28px_rgba(0,112,243,0.28)] hover:bg-[#328bf6]'}>
              {manualReviewLocked ? (
                <span>
                  <Music className="mr-2 h-4 w-4" />
                  Upload Music
                </span>
              ) : (
                <Link to="/enterprise/upload?mode=music">
                <Music className="mr-2 h-4 w-4" />
                Upload Music
                </Link>
              )}
                </Button>
                {!artistPortalUser && (
                  <Button asChild={!manualReviewLocked} disabled={manualReviewLocked} variant="outline" data-testid="enterprise-overview-open-video" className={manualReviewLocked ? 'cursor-not-allowed rounded-md border-white/10 text-gray-500 hover:bg-transparent' : 'rounded-md border-white/10 bg-white/[0.035] text-white hover:bg-white/[0.08]'}>
                    {manualReviewLocked ? (
                      <span>
                        <Video className="mr-2 h-4 w-4" />
                        Open TRB Video
                      </span>
                    ) : (
                      <Link to="/enterprise/upload?mode=video">
                        <Video className="mr-2 h-4 w-4" />
                        Open TRB Video
                      </Link>
                    )}
                  </Button>
                )}
              </div>
            </div>
            <div className="relative mt-8 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {operationsRail.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="rounded-md border border-white/10 bg-black/35 px-4 py-3 backdrop-blur">
                    <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-md bg-[#0070f3]/15 text-[#66a8ff]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.22em] text-white/42">{item.label}</p>
                    <p className="mt-1 truncate text-sm font-semibold text-white">{item.value}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {!artistPortalUser && <div className="bg-[#0b0d12]">
            <div className="border-b border-white/10 px-6 py-5">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Portal Readiness</p>
              <h3 className="mt-2 font-unbounded text-xl text-white">Portal status board</h3>
            </div>
            <div className="divide-y divide-white/10">
              {whiteLabelReadiness.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="grid gap-4 px-6 py-5 sm:grid-cols-[auto_1fr]">
                    <div className={cn('flex h-11 w-11 items-center justify-center rounded-md', item.tone)}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-[0.22em] text-white/42">{item.label}</p>
                      <p className="mt-1 truncate text-lg font-semibold text-white">{item.value}</p>
                      <p className="mt-2 text-sm leading-6 text-white/55">{item.helper}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>}
        </div>
      </motion.div>

      {canOwnerQcReleases && (
        <PortalPanel>
          <div className="grid gap-0 xl:grid-cols-[0.78fr_1.22fr]">
            <div className="border-b border-white/10 bg-[#090b10] px-6 py-5 xl:border-b-0 xl:border-r">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Label Owner QC</p>
              <h3 className="mt-2 font-unbounded text-xl text-white">Approve before TRB review</h3>
              <p className="mt-3 text-sm leading-6 text-white/58">
                White-label admins and roster seats can upload music here. Their submissions stop in this owner QC lane first, then move to the main TRB admin queue after approval.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <div className="rounded-md border border-white/10 bg-white/[0.035] p-4">
                  <p className="text-xs uppercase tracking-[0.22em] text-white/42">Waiting on label QC</p>
                  <p className="mt-2 font-unbounded text-3xl text-white">{ownerQcReleases.length}</p>
                </div>
                <div className="rounded-md border border-emerald-400/20 bg-emerald-400/10 p-4">
                  <p className="text-xs uppercase tracking-[0.22em] text-emerald-200/75">Next stop</p>
                  <p className="mt-2 font-semibold text-emerald-100">TRB admin queue</p>
                </div>
              </div>
              <Button asChild className="mt-5 w-full rounded-md bg-[#0070f3] text-white hover:bg-[#328bf6]">
                <Link to="/enterprise/qc">
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Open QC Queue
                </Link>
              </Button>
            </div>

            {renderOwnerQcRows(ownerQcPreviewReleases, { compact: true })}
          </div>
        </PortalPanel>
      )}

      {!artistPortalUser && <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <PortalPanel>
          <div className="grid gap-5 p-6 md:grid-cols-[auto_1fr]">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#0070f3]/15">
              <Sparkles className="h-6 w-6 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.3em] text-[#66a8ff]">Enterprise Concierge</p>
              <h3 className="mt-2 font-unbounded text-xl text-white">Priority support line</h3>
              <p className="mt-2 text-sm leading-6 text-white/60">
                Your enterprise workspace gets a faster path for release issues, account setup, team questions, and launch blockers.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-emerald-200/80">Queue</p>
                  <p className="mt-2 font-semibold text-emerald-100">Priority</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Manager</p>
                  <p className="mt-2 truncate font-semibold text-white">{user?.account_manager?.name || 'TRB Enterprise Team'}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">SLA</p>
                  <p className="mt-2 font-semibold text-white">Fast review</p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  <a href={SUPPORT_CENTER_URL}>
                    <Clock className="mr-2 h-4 w-4" />
                    Open Priority Support
                  </a>
                </Button>
                <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                  <Link to="/support/new">
                    <Send className="mr-2 h-4 w-4" />
                    Start Ticket
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </PortalPanel>

        <PortalPanel>
          <div className="grid gap-5 p-6 md:grid-cols-[auto_1fr]">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white/[0.06]">
              <Globe className="h-6 w-6 text-[#66a8ff]" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.3em] text-[#66a8ff]">Brand Settings</p>
              <h3 className="mt-2 font-unbounded text-xl text-white">{portalLabelName}</h3>
              <p className="mt-2 text-sm leading-6 text-white/60">
                Keep the white-label access page, logo, public site, and distributor name aligned from one branded control area.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Access Page</p>
                  <p className="mt-2 text-sm text-white">Company login, hero, and logo</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-white/45">Public Brand</p>
                  <p className="mt-2 text-sm text-white">Website profile and visuals</p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  <Link to="/website">
                    <Globe className="mr-2 h-4 w-4" />
                    Edit Brand
                  </Link>
                </Button>
                <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                  <Link to="/overview">
                    <Building2 className="mr-2 h-4 w-4" />
                    View Workspace
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </PortalPanel>
      </div>}

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard
          label="Total Net Revenue"
          value={formatMoney(totalRevenue)}
          helper="Revenue, royalties, and service income folded into one view."
          icon={DollarSign}
          tone="text-emerald-300"
        />
        <MetricCard
          label="Live Assets"
          value={String(liveAssets)}
          helper={`${totalTracks} tracks and ${totalVideos} videos currently represented.`}
          icon={FileVideo}
          tone="text-[#66a8ff]"
        />
        {!artistPortalUser && (
          <MetricCard
            label="Roster Artists"
            value={String(groupedCatalogArtists.length)}
            helper="Artists currently represented inside this portal."
            icon={Users}
            tone="text-[#66a8ff]"
          />
        )}
        <Card className="border-white/10 bg-surface text-white">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-white/60">
              <BadgeCheck className="h-4 w-4 text-emerald-300" />
              Verification Status
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-end justify-between gap-4">
            <div>
              <div className="text-3xl font-semibold text-white">{artistPortalUser ? artistVerificationBadge : verifiedBadge}</div>
              <p className="mt-2 text-sm leading-6 text-white/55">
                {artistPortalUser ? 'Your current artist verification posture.' : 'TRB video and platform verification posture.'}
              </p>
            </div>
            <Badge className={artistVerificationBadge === 'Certified' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}>
              {artistVerificationBadge === 'Certified' ? 'Live' : 'Pending'}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <PortalPanel>
        <div className="grid gap-4 p-5 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <p className="text-[11px] uppercase tracking-[0.24em] text-[#66a8ff]">Workspace Launchpad</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Start the next job fast</h3>
            <p className="mt-2 text-sm leading-6 text-white/55">
              {artistPortalUser
                ? 'Upload, review your music, check payouts, and open support from one row.'
                : 'Upload, review catalog health, manage seats, update the public access page, or open support from one row.'}
            </p>
          </div>
          <div className={cn('grid gap-2 lg:min-w-[680px]', artistPortalUser ? 'sm:grid-cols-4' : canOwnerQcReleases ? 'sm:grid-cols-6' : 'sm:grid-cols-5')}>
            <Button asChild className="justify-start bg-[#0070f3] text-white hover:bg-[#328bf6]">
              <Link to="/enterprise/upload">
                <UploadCloud className="mr-2 h-4 w-4" />
                Upload
              </Link>
            </Button>
            {!artistPortalUser && canOwnerQcReleases && (
              <Button asChild variant="outline" className="justify-start border-amber-400/20 bg-amber-400/10 text-amber-100 hover:bg-amber-400/15">
                <Link to="/enterprise/qc">
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  QC Queue
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <Link to={artistPortalUser ? '/music' : '/catalog'}>
                <Disc className="mr-2 h-4 w-4" />
                {artistPortalUser ? 'Music' : 'Catalog'}
              </Link>
            </Button>
            {!artistPortalUser && (
              <>
                <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                  <Link to="/enterprise/dashboard/team">
                    <Users className="mr-2 h-4 w-4" />
                    Team
                  </Link>
                </Button>
                <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                  <Link to="/website">
                    <Globe className="mr-2 h-4 w-4" />
                    Website
                  </Link>
                </Button>
              </>
            )}
            {artistPortalUser && (
              <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Link to="/bank">
                  <Wallet className="mr-2 h-4 w-4" />
                  Bank
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <a href={SUPPORT_CENTER_URL}>
                <Clock className="mr-2 h-4 w-4" />
                Support
              </a>
            </Button>
          </div>
        </div>
      </PortalPanel>

      <div className="grid gap-4 lg:grid-cols-4">
        {!artistPortalUser && (
          <PortalPanel>
            <div className="p-5">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
                <Building2 className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <p className="text-xs uppercase tracking-[0.2em] text-white/45">Brand</p>
              <p className="mt-2 truncate text-xl font-semibold text-white">{portalLabelName}</p>
              <p className="mt-2 min-h-10 text-sm leading-5 text-white/55">Company name, logo, access page, and public label website.</p>
              <Button asChild variant="outline" className="mt-4 w-full justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Link to="/website">
                  <Globe className="mr-2 h-4 w-4" />
                  Manage Brand
                </Link>
              </Button>
            </div>
          </PortalPanel>
        )}

        <PortalPanel>
          <div className="p-5">
            <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-lg ${hasW9 ? 'bg-emerald-500/15' : 'bg-amber-500/15'}`}>
              {hasW9 ? <ShieldCheck className="h-5 w-5 text-emerald-300" /> : <Clock className="h-5 w-5 text-amber-300" />}
            </div>
            <p className="text-xs uppercase tracking-[0.2em] text-white/45">Compliance</p>
            <p className="mt-2 text-xl font-semibold text-white">{hasW9 ? 'Verified' : 'W-9 Needed'}</p>
            <p className="mt-2 min-h-10 text-sm leading-5 text-white/55">Identity, tax, and payout readiness for the workspace.</p>
            {!hasW9 && (
              <form onSubmit={handleComplianceUpload} className="mt-4 space-y-2">
                <Input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={(event) => setComplianceFile(event.target.files?.[0] || null)}
                  disabled={manualReviewLocked}
                  className="border-white/10 bg-surface-elevated text-white"
                />
                <Button type="submit" disabled={!complianceFile || complianceSaving || manualReviewLocked} className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  {complianceSaving ? 'Uploading...' : 'Upload W-9'}
                </Button>
              </form>
            )}
          </div>
        </PortalPanel>

        <PortalPanel>
          <div className="p-5">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15">
              <Wallet className="h-5 w-5 text-emerald-300" />
            </div>
            <p className="text-xs uppercase tracking-[0.2em] text-white/45">Wallet</p>
            <p className="mt-2 text-xl font-semibold text-white">{formatMoney(stats?.wallet_balance ?? bankSummary?.wallet_balance ?? bankSummary?.bank_balance ?? 0)}</p>
            <p className="mt-2 min-h-10 text-sm leading-5 text-white/55">Available balance, withdrawals, and recent financial activity.</p>
            <Button asChild variant="outline" className="mt-4 w-full justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <Link to={artistPortalUser ? '/bank' : '/finance'}>
                <DollarSign className="mr-2 h-4 w-4" />
                {artistPortalUser ? 'Open Bank' : 'Open Finance'}
              </Link>
            </Button>
          </div>
        </PortalPanel>

        <PortalPanel>
          <div className="p-5">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
              <Fingerprint className="h-5 w-5 text-[#66a8ff]" />
            </div>
            <p className="text-xs uppercase tracking-[0.2em] text-white/45">Release Codes</p>
            <p className="mt-2 truncate text-xl font-semibold text-white">{displayUpc}</p>
            <p className="mt-2 min-h-10 text-sm leading-5 text-white/55">UPC and ISRC references from the newest catalog item.</p>
            <Button asChild variant="outline" className="mt-4 w-full justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <Link to={artistPortalUser ? '/music' : '/catalog'}>
                <Music2 className="mr-2 h-4 w-4" />
                {artistPortalUser ? 'View Music' : 'View Catalog'}
              </Link>
            </Button>
          </div>
        </PortalPanel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <PortalPanel className="overflow-hidden">
          <div className="border-b border-white/10 px-6 py-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">30 Day Trend</p>
                <h3 className="mt-2 font-unbounded text-xl text-white">Streams and revenue movement</h3>
              </div>
              <Badge className="border-white/10 bg-white/[0.04] text-white/70">Last 30 days</Badge>
            </div>
          </div>
          <div className="h-[340px] min-w-0 px-4 py-6">
            <StableResponsiveContainer>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="portalRevenueGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0070f3" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#0070f3" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                <XAxis dataKey="label" stroke="#666" fontSize={11} tickLine={false} axisLine={{ stroke: '#2a2a2a' }} />
                <YAxis stroke="#666" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(value) => `$${value}`} />
                <ChartTooltip
                  contentStyle={{
                    backgroundColor: '#111111',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '16px',
                    boxShadow: '0 30px 80px rgba(0,0,0,0.45)',
                  }}
                  labelStyle={{ color: '#fff', fontWeight: 700, marginBottom: 4 }}
                  itemStyle={{ color: '#66a8ff' }}
                  formatter={(value) => [formatMoney(value), 'Revenue']}
                />
                <Area
                  type="monotone"
                  dataKey="earnings"
                  stroke="#0070f3"
                  strokeWidth={2.25}
                  fill="url(#portalRevenueGradient)"
                  dot={{ fill: '#66a8ff', strokeWidth: 0, r: 3 }}
                  activeDot={{ r: 6, fill: '#ffffff', stroke: '#0070f3', strokeWidth: 2 }}
                />
              </AreaChart>
            </StableResponsiveContainer>
          </div>
        </PortalPanel>

        <div className="space-y-4">
          <PortalPanel>
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Portal Health</p>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.22em] text-white/45">Pending Review</p>
                <p className="mt-2 text-2xl font-semibold text-white">{stats?.pending_releases ?? recentSubmissions.filter((row) => row.status !== 'Live').length}</p>
                <p className="mt-2 text-sm text-white/55">Current items waiting on delivery or approval.</p>
              </div>
              {!artistPortalUser && (
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.22em] text-white/45">Team Seats</p>
                  <p className="mt-2 text-2xl font-semibold text-white">
                    {activeMembers}/{teamSeatCap || 'Unset'}
                  </p>
                  <p className="mt-2 text-sm text-white/55">
                    {pendingInvites} invite{pendingInvites === 1 ? '' : 's'} waiting on review.
                  </p>
                </div>
              )}
            </div>
          </PortalPanel>

          <PortalPanel>
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Quick Links</p>
            </div>
            <div className="grid gap-3 px-5 py-4">
              <Button asChild={!manualReviewLocked} disabled={manualReviewLocked} className={manualReviewLocked ? 'justify-start border border-white/10 bg-white/10 text-gray-400 hover:bg-white/10' : 'justify-start border border-[#0070f3]/40 bg-[#0070f3] text-white hover:bg-[#328bf6]'}>
                {manualReviewLocked ? (
                  <span>
                    <UploadCloud className="mr-2 h-4 w-4" />
                    Open Upload
                  </span>
                ) : (
                  <Link to="/enterprise/upload">
                  <UploadCloud className="mr-2 h-4 w-4" />
                  Open Upload
                  </Link>
                )}
              </Button>
              {!artistPortalUser && (
                <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                  <Link to="/enterprise/dashboard/team">
                    <Users className="mr-2 h-4 w-4" />
                    Open Team & Seats
                  </Link>
                </Button>
              )}
              {artistPortalUser && (
                <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                  <Link to="/music">
                    <Disc className="mr-2 h-4 w-4" />
                    Open Music
                  </Link>
                </Button>
              )}
            </div>
          </PortalPanel>
        </div>
      </div>

      {canManageLabelBranding && (
        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Label Branding</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Keep the label name consistent</h3>
          </div>
          <div className="grid gap-6 px-6 py-5 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="space-y-4">
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Current Label</p>
                <p className="mt-2 text-xl font-semibold text-white">{user?.label_name || 'No label name set yet'}</p>
                <p className="mt-2 text-sm leading-6 text-white/60">
                  Your releases will show "Provided to YouTube by {user?.label_name || '[Your Label Name]'}"
                </p>
              </div>
              <form onSubmit={handleSaveLabelName} className="space-y-3">
                <div>
                  <Label htmlFor="enterprise-label-name" className="text-gray-300">Record Label Name</Label>
                  <Input
                    id="enterprise-label-name"
                    value={labelName}
                    onChange={(e) => setLabelName(e.target.value)}
                    placeholder="Enter your label name"
                    disabled={manualReviewLocked}
                    className="mt-1 border-white/10 bg-surface-elevated text-white placeholder:text-white/30"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={labelSaving || manualReviewLocked || !labelName.trim() || labelName.trim() === (user?.label_name || '').trim()}
                  className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                >
                  {labelSaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Label Name'
                  )}
                </Button>
                {labelFeedback && (
                  <p className={`text-sm flex items-center gap-2 ${labelFeedback.includes('successfully') ? 'text-emerald-400' : 'text-red-400'}`}>
                    {labelFeedback.includes('successfully') && <CheckCircle2 className="h-4 w-4" />}
                    {labelFeedback}
                  </p>
                )}
              </form>
            </div>

            <div className="space-y-4">
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Compliance Status</p>
                {hasW9 ? (
                  <div className="mt-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="h-5 w-5 text-emerald-300" />
                      <p className="font-semibold text-emerald-100">Identity Verified &amp; Payouts Active.</p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    <span className="inline-flex rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-100">
                      Payout Status: Pending (Tax Form Required).
                    </span>
                    <form onSubmit={handleComplianceUpload} className="space-y-3">
                      <Input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        onChange={(event) => setComplianceFile(event.target.files?.[0] || null)}
                        className="border-white/10 bg-surface-elevated text-white"
                      />
                      <Button
                        type="submit"
                        disabled={!complianceFile || complianceSaving}
                        className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                      >
                        {complianceSaving ? 'Uploading...' : 'Upload W-9'}
                      </Button>
                    </form>
                    {complianceFeedback && (
                      <p className={`text-sm ${complianceFeedback.includes('Failed') ? 'text-red-400' : 'text-emerald-300'}`}>
                        {complianceFeedback}
                      </p>
                    )}
                    <TaxComplianceModule />
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Release Codes</p>
                {fingerprintRelease ? (
                  <div className="mt-3 space-y-4">
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Release</p>
                      <p className="mt-1 font-semibold text-white">{fingerprintRelease.title || 'Untitled release'}</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">UPC</p>
                        <p className="mt-2 font-mono text-lg text-white">{displayUpc}</p>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-gray-500">ISRC</p>
                        <p className="mt-2 font-mono text-lg text-white">{displayIsrc}</p>
                      </div>
                    </div>
                    <p className="text-sm text-gray-400">
                      These are the registration codes tied to your release and track metadata.
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-sm text-gray-400">
                    Add a release to see its UPC and ISRC codes here.
                  </div>
                )}
              </div>
            </div>
          </div>
        </PortalPanel>
      )}

      <div className={`grid grid-cols-2 ${mainStatCards.length > 4 ? 'xl:grid-cols-6 lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
        {mainStatCards.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.05 }}
              className="rounded-lg border border-white/10 bg-surface p-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${stat.bgColor}`}>
                  <Icon className={`h-5 w-5 ${stat.color}`} />
                </div>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mb-1 text-sm text-gray-400">{stat.label}</p>
              <p className="font-unbounded text-2xl font-bold text-white">{stat.value}</p>
            </motion.div>
          );
        })}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="rounded-lg border border-white/10 bg-surface p-6"
      >
        <div className="mb-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[#66a8ff]">What’s happening now</p>
            <h2 className="font-unbounded text-xl text-white">A quick look at your releases</h2>
            <p className="mt-2 max-w-2xl text-sm text-gray-400">
              See upcoming drops, anything that needs a little attention, and links that are ready to share.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:min-w-[420px]">
            {commandCenterSummary.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-lg ${item.tone}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="text-xs text-gray-500">{item.label}</p>
                  <p className="font-unbounded text-2xl text-white">{item.value}</p>
                </div>
              );
            })}
          </div>
        </div>

        {commandCenterItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center">
            <p className="mb-2 font-medium text-white">No releases in motion yet</p>
            <p className="mb-4 text-sm text-gray-400">Your next upload will start filling in the command center automatically.</p>
              <Link to="/enterprise/upload">
                <Button className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                  <Music className="mr-2 h-4 w-4" />
                  Start a release
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {commandCenterItems.map((release) => (
              <div key={release.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">{release.title}</p>
                    <p className="text-sm text-gray-400">{(release.primary_artists || []).join(', ') || 'Unassigned artist'}</p>
                  </div>
                  <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${release.badgeClass}`}>
                    {release.badge}
                  </span>
                </div>
                <p className="mb-4 text-sm text-gray-300">{release.helper}</p>
                <div className="flex flex-wrap gap-2">
                  <Link to={getEnterpriseReleaseEditUrl(release.id)}>
                    <Button size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5">
                      Edit Release
                    </Button>
                  </Link>
                  {release.smart_link_url && (
                    <a href={release.smart_link_url} target="_blank" rel="noreferrer">
                      <Button size="sm" variant="ghost" className="text-[#66a8ff] hover:bg-[#0070f3]/10">
                        Open Smart Link
                      </Button>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.div>

      <PortalPanel>
        <div className="border-b border-white/10 px-6 py-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Release Timeline</p>
              <h3 className="mt-2 font-unbounded text-xl text-white">Enterprise release movement</h3>
              <p className="mt-2 text-sm leading-6 text-white/55">
                The same draft-to-delivery timeline from Music, pulled into the enterprise command layer for faster review.
              </p>
            </div>
            <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <Link to="/catalog">
                <Disc className="mr-2 h-4 w-4" />
                Open Catalog
              </Link>
            </Button>
          </div>
        </div>
        <div className="grid gap-4 p-6 xl:grid-cols-3">
          {timelineReleases.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-6 text-center text-white/55 xl:col-span-3">
              No releases are moving through the enterprise timeline yet.
            </div>
          ) : timelineReleases.map((release) => (
            <div key={release.id} className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{release.title || 'Untitled Release'}</p>
                  <p className="mt-1 truncate text-sm text-gray-400">{(release.primary_artists || []).join(', ') || release.assigned_artist_name || 'Unassigned artist'}</p>
                </div>
                <Badge className="shrink-0 border-white/10 bg-white/[0.04] text-white/70">
                  {release.release_date || 'No date'}
                </Badge>
              </div>
              <ReleaseTimelineTracker release={release} compact showHeader={false} />
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  <Link to={getEnterpriseReleaseEditUrl(release.id)}>
                    Edit Release
                  </Link>
                </Button>
                <Button asChild size="sm" variant="ghost" className="text-[#66a8ff] hover:bg-[#0070f3]/10">
                  <Link to={`/music/${release.id}/command-center`}>
                    Command Center
                  </Link>
                </Button>
              </div>
            </div>
          ))}
        </div>
      </PortalPanel>

      <div className="grid gap-6 lg:grid-cols-3">
        {teamData?.members?.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.08 }}
            className="rounded-lg border border-white/10 bg-surface p-6"
          >
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/15">
                <Users className="h-5 w-5 text-cyan-300" />
              </div>
              <div>
                <h2 className="font-unbounded font-semibold text-white">Artist Roster</h2>
                <p className="text-xs text-gray-500">Track readiness before uploads start</p>
              </div>
            </div>
            <div className="mb-4 grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-3 text-center">
                <p className="text-xs text-gray-500">Total</p>
                <p className="text-xl font-semibold text-white">{stats?.roster_total || 0}</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-3 text-center">
                <p className="text-xs text-gray-500">Ready</p>
                <p className="text-xl font-semibold text-blue-200">{stats?.roster_ready || 0}</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-surface-elevated p-3 text-center">
                <p className="text-xs text-gray-500">Active</p>
                <p className="text-xl font-semibold text-emerald-300">{stats?.roster_active || 0}</p>
              </div>
            </div>
            <Link to="/enterprise/artists">
              <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5">
                Open Artist Roster
                <ArrowUpRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </motion.div>
        )}

        {(stats?.assigned_artists || []).length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.12 }}
            className="rounded-lg border border-white/10 bg-surface p-6"
          >
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0070f3]/15">
                <Music className="h-5 w-5 text-[#0070f3]" />
              </div>
              <div>
                <h2 className="font-unbounded font-semibold text-white">Roster Workload</h2>
                <p className="text-xs text-gray-500">Top assigned artists in your release queue</p>
              </div>
            </div>
            <div className="space-y-3">
              {stats.assigned_artists.map((artist) => (
                <div key={artist.name} className="flex items-center justify-between rounded-lg border border-white/10 bg-surface-elevated px-3 py-2">
                  <span className="truncate text-sm text-white">{artist.name}</span>
                  <span className="text-xs text-gray-400">{artist.count} release{artist.count === 1 ? '' : 's'}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {nextUnlocks[effectivePlan] && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.16 }}
            className="rounded-lg border border-white/10 bg-surface p-6"
          >
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
              <div>
                <h2 className="font-unbounded font-semibold text-white">Next Unlocks</h2>
                <p className="text-xs text-gray-500">Plan upgrades that add the most value next</p>
              </div>
            </div>
            <div className="mb-4 space-y-3">
              {nextUnlocks[effectivePlan].map((item) => (
                <div key={item} className="rounded-lg border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-gray-300">
                  {item}
                </div>
              ))}
            </div>
            <Link to="/pricing">
              <Button variant="outline" className="w-full border-white/10 text-white hover:bg-white/5">
                View Plans
                <ArrowUpRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </motion.div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2 }}
          className="rounded-lg border border-white/10 bg-surface p-6 lg:col-span-2"
        >
          <div className="mb-6 flex items-center justify-between">
            <h2 className="font-unbounded font-semibold text-white">Activity</h2>
            <span className="text-xs text-gray-400">Recent performance</span>
          </div>

          {streamActivityData.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#0070f3]/10">
                <BarChart3 className="h-8 w-8 text-[#0070f3]/50" />
              </div>
              <p className="mb-2 text-center text-gray-400">No stream activity yet</p>
              <p className="max-w-xs text-center text-sm text-gray-500">
                Imported Spotify and Apple Music reports will show up here once boardroom syncs them.
              </p>
            </div>
          ) : (
            <div className="h-64 min-w-0">
              <StableResponsiveContainer>
                <AreaChart data={streamActivityData}>
                  <defs>
                    <linearGradient id="streamActivityGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0070f3" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#0070f3" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="label" stroke="#555" fontSize={11} tickLine={false} axisLine={{ stroke: '#333' }} />
                  <YAxis stroke="#555" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(value) => Number(value || 0).toLocaleString()} />
                  <ChartTooltip
                    contentStyle={{
                      backgroundColor: '#1a1d24',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '8px',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
                    }}
                    labelStyle={{ color: '#fff', fontWeight: 600, marginBottom: 4 }}
                    itemStyle={{ color: '#0070f3' }}
                    formatter={(value) => [Number(value || 0).toLocaleString(), 'Streams']}
                  />
                  <Area
                    type="monotone"
                    dataKey="streams"
                    stroke="#0070f3"
                    strokeWidth={2}
                    fill="url(#streamActivityGradient)"
                    dot={{ fill: '#0070f3', strokeWidth: 0, r: 3 }}
                    activeDot={{ r: 6, fill: '#0070f3', stroke: '#fff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </StableResponsiveContainer>
            </div>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.24 }}
          className="rounded-lg border border-white/10 bg-surface p-6"
        >
          <h2 className="mb-6 font-unbounded font-semibold text-white">Your wallet</h2>
          <div className="mb-6 rounded-lg border border-white/10 bg-surface-elevated py-6 text-center">
            <p className="mb-1 text-sm text-gray-400">Available balance</p>
            <p className="font-unbounded text-3xl font-bold text-white">
              ${(stats?.wallet_balance || 0).toFixed(2)}
            </p>
          </div>

          <div className="space-y-4">
            <Link to="/bank">
              <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
                View Bank
                <ArrowUpRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>

          <div className="mt-6 border-t border-white/10 pt-6">
            <p className="mb-2 text-xs text-gray-500">Quick snapshot</p>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Approved releases</span>
                <span className="text-white">{stats?.approved_releases || 0}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Pending review</span>
                <span className="text-amber-400">{stats?.pending_releases || 0}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.28 }}
        className="rounded-lg border border-white/10 bg-surface p-6"
      >
        <h2 className="mb-4 font-unbounded font-semibold text-white">Quick actions</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          <Link to="/enterprise/upload">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <Music className="mr-2 h-4 w-4 text-[#0070f3]" />
              New Release
            </Button>
          </Link>
          <Link to="/catalog">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <Disc className="mr-2 h-4 w-4 text-[#0070f3]" />
              Catalog
            </Button>
          </Link>
          <Link to="/video-network">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <Video className="mr-2 h-4 w-4 text-[#0070f3]" />
              TRB Video
            </Button>
          </Link>
          <Link to="/content-id">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <ShieldCheck className="mr-2 h-4 w-4 text-[#0070f3]" />
              Content ID
            </Button>
          </Link>
          <Link to="/fans">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <Radio className="mr-2 h-4 w-4 text-[#0070f3]" />
              Fans
            </Button>
          </Link>
          <Link to="/awards">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <BadgeCheck className="mr-2 h-4 w-4 text-[#0070f3]" />
              Awards
            </Button>
          </Link>
          <Link to="/finance">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <DollarSign className="mr-2 h-4 w-4 text-[#0070f3]" />
              Finance
            </Button>
          </Link>
          <Link to="/bank">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <Wallet className="mr-2 h-4 w-4 text-[#0070f3]" />
              Bank
            </Button>
          </Link>
          <Link to="/tools">
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <TrendingUp className="mr-2 h-4 w-4 text-[#0070f3]" />
              Tools
            </Button>
          </Link>
          <a href={SUPPORT_CENTER_URL}>
            <Button variant="outline" className="w-full justify-start border-white/10 text-white hover:bg-white/5">
              <Clock className="mr-2 h-4 w-4 text-[#0070f3]" />
              Support
            </Button>
          </a>
        </div>
      </motion.div>

      <PortalPanel>
        <div className="border-b border-white/10 px-6 py-5">
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Recent Submissions</p>
          <h3 className="mt-2 font-unbounded text-xl text-white">Queue of the last five uploads</h3>
        </div>
        <div className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-white/10 hover:bg-transparent">
                <TableHead className="pl-6 text-white/50">Release</TableHead>
                <TableHead className="text-white/50">Type</TableHead>
                <TableHead className="text-white/50">Submitted</TableHead>
                <TableHead className="text-white/50">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentSubmissions.length === 0 ? (
                <TableRow className="border-white/10">
                  <TableCell colSpan={4} className="py-16 text-center text-white/50">
                    No submissions are available yet.
                  </TableCell>
                </TableRow>
              ) : recentSubmissions.map((row) => (
                <TableRow key={row.id} className="border-white/10 hover:bg-white/[0.03]">
                  <TableCell className="pl-6">
                    <div className="font-medium text-white">{row.title}</div>
                    <div className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">{row.artist}</div>
                  </TableCell>
                  <TableCell className="text-white/70">{row.assetType}</TableCell>
                  <TableCell className="text-white/70">{row.submittedAt}</TableCell>
                  <TableCell>
                    <GlowingStatus status={row.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </PortalPanel>
    </div>
  );

  const catalogContent = (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={sectionEyebrow}
        title={sectionTitle}
        body={sectionSubtitle}
        action={(
          <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Link to="/enterprise/upload">
              <UploadCloud className="mr-2 h-4 w-4" />
              Open Enterprise Upload
            </Link>
          </Button>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="All Releases" value={String(releases.length)} helper="Total items in the portal catalog." icon={Music2} tone="text-[#66a8ff]" />
        <MetricCard label="Audio Tracks" value={String(totalTracks)} helper="Tracks represented across the catalog." icon={Music2} tone="text-[#66a8ff]" />
        <MetricCard label="Video Items" value={String(totalVideos)} helper="Music videos and TRB-ready assets." icon={FileVideo} tone="text-[#66a8ff]" />
        <MetricCard label="Roster Artists" value={String(groupedCatalogArtists.length)} helper="Artists represented across the enterprise catalog." icon={Users} tone="text-[#66a8ff]" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Enterprise Standard</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Enterprise release intake</h3>
          </div>
          <div className="space-y-4 px-6 py-5">
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Enterprise Import Rule</p>
              <p className="mt-3 text-sm leading-6 text-white/65">
                Enterprise users can import and submit from this portal alone, with metadata, assets, review, and approval all staying in the enterprise workspace.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                <Link to="/enterprise/upload">
                  <UploadCloud className="mr-2 h-4 w-4" />
                  Open Enterprise Upload
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Link to="/overview">Back to Overview</Link>
              </Button>
            </div>
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Workflow</p>
              <p className="mt-3 text-sm leading-6 text-white/65">
                Metadata, audio/video assets, splits, and review all happen in the enterprise pipeline so there is no shared handoff to maintain.
              </p>
            </div>
          </div>
        </PortalPanel>

        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Artist Split</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Catalog by artist</h3>
          </div>
          <div className="space-y-4 px-6 py-5">
            {groupedCatalogArtists.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-black/40 px-6 py-16 text-center text-white/50">
                No catalog items yet.
              </div>
            ) : groupedCatalogArtists.map((group) => (
              <div key={group.artist_name} className="rounded-3xl border border-white/10 bg-black/40">
                <div className="flex flex-col gap-3 border-b border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="font-unbounded text-lg text-white">{group.artist_name}</h4>
                    <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/40">
                      {group.release_count} releases • {group.track_count} tracks
                    </p>
                  </div>
                </div>
                <div className="overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10 hover:bg-transparent">
                        <TableHead className="pl-5 text-white/50">Release</TableHead>
                        <TableHead className="text-white/50">Type</TableHead>
                        <TableHead className="text-white/50">Tracks</TableHead>
                        <TableHead className="text-white/50">Updated</TableHead>
                        <TableHead className="text-white/50">State</TableHead>
                        <TableHead className="pr-5 text-right text-white/50">Edit</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.releases.map((release) => {
                        const status = deriveQueueStatus(release);
                        return (
                          <TableRow key={`${group.artist_name}-${release.id}`} className="border-white/10 hover:bg-white/[0.03]">
                            <TableCell className="pl-5">
                              <div className="font-medium text-white">{release.title || 'Untitled Release'}</div>
                              <div className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">
                                {release.catalog_number || release.upc || 'No catalog code yet'}
                              </div>
                            </TableCell>
                            <TableCell className="text-white/70">{deriveAssetType(release)}</TableCell>
                            <TableCell className="text-white/70">{Number(release?.tracks?.length || 0)}</TableCell>
                            <TableCell className="text-white/70">{formatDate(release.updated_at || release.created_at)}</TableCell>
                            <TableCell><GlowingStatus status={status} /></TableCell>
                            <TableCell className="pr-5 text-right">
                              <Button asChild size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5">
                                <Link to={getEnterpriseReleaseEditUrl(release.id)}>Edit</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))}
          </div>
        </PortalPanel>
      </div>
    </div>
  );

  const vevoContent = (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={sectionEyebrow}
        title={sectionTitle}
        body={sectionSubtitle}
        action={(
          <Button onClick={() => setVevoModalOpen(true)} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Plus className="mr-2 h-4 w-4" />
            New Submission
          </Button>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="Video Queue" value={String(videoReleases.length)} helper="Current video-focused releases in play." icon={FileVideo} tone="text-[#66a8ff]" />
        <MetricCard label="Ready for Review" value={String(videoReleases.filter((release) => deriveQueueStatus(release) === 'Processing').length)} helper="Items waiting on assets or approval." icon={Clock3} tone="text-amber-300" />
        <MetricCard label="Action Required" value={String(videoReleases.filter((release) => deriveQueueStatus(release) === 'Action Required').length)} helper="Needs attention before delivery." icon={AlertTriangle} tone="text-red-300" />
        <MetricCard label="Verified Status" value={verifiedBadge} helper="Your current TRB video posture in the portal." icon={BadgeCheck} tone="text-emerald-300" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Submission Queue</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Recent video deliveries</h3>
          </div>
          <div className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-white/10 hover:bg-transparent">
                  <TableHead className="pl-6 text-white/50">Title</TableHead>
                  <TableHead className="text-white/50">ISRC</TableHead>
                  <TableHead className="text-white/50">Submitted</TableHead>
                  <TableHead className="text-white/50">Status</TableHead>
                  <TableHead className="text-white/50 text-right">Edit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {videoReleases.length === 0 ? (
                  <TableRow className="border-white/10">
                    <TableCell colSpan={5} className="py-16 text-center text-white/50">No video submissions yet.</TableCell>
                  </TableRow>
                ) : videoReleases.map((release) => (
                  <TableRow key={release.id} className="border-white/10 hover:bg-white/[0.03]">
                    <TableCell className="pl-6">
                      <div className="font-medium text-white">{release.title || 'Untitled Release'}</div>
                      <div className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">
                        {Array.isArray(release.primary_artists) && release.primary_artists.length ? release.primary_artists.join(', ') : release.label_name || 'Unknown'}
                      </div>
                    </TableCell>
                    <TableCell className="text-white/70">{release.isrc || 'Distributor generated'}</TableCell>
                    <TableCell className="text-white/70">{formatDate(release.updated_at || release.created_at)}</TableCell>
                    <TableCell><GlowingStatus status={deriveQueueStatus(release)} /></TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5">
                        <Link to={getEnterpriseReleaseEditUrl(release.id)}>Edit</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </PortalPanel>

        <div className="space-y-4">
          <PortalPanel>
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Video Rules</p>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <div className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-[#66a8ff]" />
                  <p className="font-medium text-white">4K master required</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">Upload the main video first, then the thumbnail or PR photo.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-[#66a8ff]" />
                  <p className="font-medium text-white">2400px asset target</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">The thumbnail / PR photo should be the highest quality version you have on hand.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#66a8ff]" />
                  <p className="font-medium text-white">$40 review fee</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">The final step keeps release review and payment inside the enterprise path.</p>
              </div>
            </div>
          </PortalPanel>

          <Button onClick={() => setVevoModalOpen(true)} className="h-12 w-full bg-[#0070f3] text-white hover:bg-[#328bf6]">
            <Plus className="mr-2 h-4 w-4" />
            New Submission
          </Button>
        </div>
      </div>
    </div>
  );

  const financeContent = (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={sectionEyebrow}
        title={sectionTitle}
        body={sectionSubtitle}
        action={(
          <Button onClick={loadData} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
            <RefreshCcw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="Bank Balance" value={formatMoney(bankSummary?.bank_balance ?? bankSummary?.wallet_balance ?? totalRevenue)} helper="Available funds in the portal bank." icon={Wallet} tone="text-emerald-300" />
        <MetricCard label="Pending Withdrawals" value={formatMoney(bankSummary?.pending_withdrawals ?? 0)} helper="Queued payout requests waiting to clear." icon={ArrowDownRight} tone="text-amber-300" />
        <MetricCard label="Net Income" value={formatMoney(bankSummary?.net_income ?? totalRevenue)} helper="Net income from earnings and transactions." icon={ArrowUpRight} tone="text-[#66a8ff]" />
        <MetricCard label="Receipts" value={String((bankSummary?.transactions || bankSummary?.transaction_history || []).length)} helper="Recent transaction and receipt records." icon={ReceiptText} tone="text-[#66a8ff]" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Ledger</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Recent financial activity</h3>
          </div>
          <div className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-white/10 hover:bg-transparent">
                  <TableHead className="pl-6 text-white/50">Date</TableHead>
                  <TableHead className="text-white/50">Type</TableHead>
                  <TableHead className="text-white/50">Source</TableHead>
                  <TableHead className="text-white/50 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledgerRows.length === 0 ? (
                  <TableRow className="border-white/10">
                    <TableCell colSpan={4} className="py-16 text-center text-white/50">No ledger entries available.</TableCell>
                  </TableRow>
                ) : ledgerRows.map((row) => (
                  <TableRow key={row.id} className="border-white/10 hover:bg-white/[0.03]">
                    <TableCell className="pl-6 text-white/70">{formatDateTime(row.date)}</TableCell>
                    <TableCell className="text-white/70">{row.kind}</TableCell>
                    <TableCell>
                      <div className="font-medium text-white">{row.label}</div>
                      <div className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">{row.status}</div>
                    </TableCell>
                    <TableCell className={cn('text-right font-medium', row.amount < 0 ? 'text-red-200' : 'text-emerald-200')}>
                      {row.amount < 0 ? '-' : '+'}{formatMoney(Math.abs(row.amount || 0))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </PortalPanel>

        <PortalPanel>
          <div className="border-b border-white/10 px-5 py-4">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Payout Profile</p>
          </div>
          <div className="space-y-4 px-5 py-4">
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Status</p>
              <p className="mt-2 text-2xl font-semibold text-white">Ready</p>
              <p className="mt-2 text-sm leading-6 text-white/60">Your payout tools and receipt history are available in the ledger below.</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Next Payout</p>
              <p className="mt-2 text-2xl font-semibold text-white">{formatMoney(bankSummary?.pending_withdrawals ?? 0)}</p>
              <p className="mt-2 text-sm leading-6 text-white/60">This reflects current pending withdrawals, not a completed payout.</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Notes</p>
              <p className="mt-2 text-sm leading-6 text-white/60">
                The ledger is intentionally compact so finance work stays readable at a glance.
              </p>
            </div>
          </div>
        </PortalPanel>
      </div>

    </div>
  );

  const oacContent = (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Tools"
        title="Tools"
        body="Route YouTube official artist channel support and related requests straight into the review queue."
        action={(
          <Button onClick={handleOacSubmit} disabled={oacSubmitting || manualReviewLocked} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
            {oacSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Sending
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" />
                Send Request
              </>
            )}
          </Button>
        )}
      />

      {oacMessage ? (
        <div className="rounded-3xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
          {oacMessage}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Request Form</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Tools Request</h3>
          </div>
          <div className="space-y-4 px-6 py-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Release</Label>
                <Select value={oacForm.releaseId} onValueChange={(value) => setOacForm((current) => ({ ...current, releaseId: value }))}>
                  <SelectTrigger className="mt-2 border-white/10 bg-black/70 text-white">
                    <SelectValue placeholder="Choose a release" />
                  </SelectTrigger>
                  <SelectContent>
                    {releaseOptions.map((release) => (
                      <SelectItem key={release.id} value={release.id}>
                        {release.title || 'Untitled Release'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs uppercase tracking-[0.25em] text-white/55">YouTube Channel ID</Label>
                <Input
                  value={oacForm.channelId}
                  onChange={(event) => setOacForm((current) => ({ ...current, channelId: event.target.value }))}
                  placeholder="UC..."
                  className="mt-2 border-white/10 bg-black/70 text-white placeholder:text-white/30"
                />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Topic Link</Label>
                <Input
                  value={oacForm.topicLink}
                  onChange={(event) => setOacForm((current) => ({ ...current, topicLink: event.target.value }))}
                  placeholder="https://youtube.com/channel/..."
                  className="mt-2 border-white/10 bg-black/70 text-white placeholder:text-white/30"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Optional Notes</Label>
              <Textarea
                value={oacForm.details}
                onChange={(event) => setOacForm((current) => ({ ...current, details: event.target.value }))}
                placeholder="Add any notes for the review queue..."
                className="mt-2 min-h-[120px] border-white/10 bg-black/70 text-white placeholder:text-white/30"
              />
            </div>
          </div>
        </PortalPanel>

        <div className="space-y-4">
          <PortalPanel>
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Process</p>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-sm font-medium text-white">1. Select the release</p>
                <p className="mt-2 text-sm leading-6 text-white/60">Pick the release that needs official artist channel support.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-sm font-medium text-white">2. Enter channel details</p>
                <p className="mt-2 text-sm leading-6 text-white/60">Channel ID and topic link let the CAO team verify ownership quickly.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-sm font-medium text-white">3. Submit to review queue</p>
                <p className="mt-2 text-sm leading-6 text-white/60">The request is routed directly into the review queue and an alert is sent.</p>
              </div>
            </div>
          </PortalPanel>

          <PortalPanel>
            <div className="border-b border-white/10 px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Recent Releases</p>
            </div>
            <div className="space-y-3 px-5 py-4">
              {releaseOptions.slice(0, 4).map((release) => (
                <div key={release.id} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                  <p className="text-sm font-medium text-white">{release.title || 'Untitled Release'}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/40">{formatDate(release.updated_at || release.created_at)}</p>
                </div>
              ))}
              {releaseOptions.length === 0 ? (
                <p className="py-4 text-sm text-white/50">No releases available yet.</p>
              ) : null}
            </div>
          </PortalPanel>
        </div>
      </div>
    </div>
  );

  const teamContent = (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Team"
        title="Enterprise Team, Admins & Seats"
        body="Use this area to manage admins, team seats, and roster access without falling back to the general label workflow."
        action={(
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
              <Link to="/team">
                <Users className="mr-2 h-4 w-4" />
                Manage Admins
              </Link>
            </Button>
            <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
              <Link to="/enterprise/artists">
                <Users className="mr-2 h-4 w-4" />
                Open Artists
              </Link>
            </Button>
          </div>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="Members" value={String(activeMembers)} helper="Seats currently in use." icon={Users} tone="text-[#66a8ff]" />
        <MetricCard label="Invites" value={String(pendingInvites)} helper="Pending invitations waiting to be accepted." icon={Send} tone="text-amber-300" />
        <MetricCard label="Artist Seats" value={String(artistSeatMembers)} helper="Team members assigned to artist seat workflow." icon={Music2} tone="text-emerald-300" />
        <MetricCard label="Admin Seats" value={String(adminSeatMembers)} helper="Team members with label-manager admin access." icon={BadgeCheck} tone="text-[#66a8ff]" />
      </div>

      <PortalPanel>
        <div className="border-b border-white/10 px-6 py-5">
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Role Templates</p>
          <h3 className="mt-2 font-unbounded text-xl text-white">Invite-only enterprise seats</h3>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-white/55">
            Use these templates as the enterprise access model: owners approve, managers move releases, finance handles money, and viewers stay read-only.
          </p>
        </div>
        <div className="grid gap-4 p-6 lg:grid-cols-4">
          {enterpriseRoleTemplates.map((template) => (
            <div key={template.title} className="rounded-lg border border-white/10 bg-surface-elevated p-5">
              <div className={cn('mb-4 inline-flex rounded-full border px-3 py-1 text-xs font-semibold', template.tone)}>
                {template.title}
              </div>
              <p className="min-h-[72px] text-sm leading-6 text-white/60">{template.description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {template.access.map((item) => (
                  <span key={item} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/70">
                    {item}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </PortalPanel>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-white/10 px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Preview</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Current seats</h3>
          </div>
          <div className="grid gap-3 p-6 md:grid-cols-2">
            {teamPreview.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-black/60 p-5 text-white/55 md:col-span-2">
                No seats are active yet.
              </div>
            ) : teamPreview.map((member) => {
              const seatRole = (member.role || '').toLowerCase() === 'artist'
                ? 'Artist Seat'
                : (member.role || '').toLowerCase() === 'label_manager'
                  ? 'Team Admin'
                  : 'Viewer Seat';
              return (
                <div key={member.id} className="rounded-3xl border border-white/10 bg-black/60 p-5">
                  <p className="text-sm font-medium text-white">{member.name || `${member.first_name || ''} ${member.last_name || ''}`.trim() || member.email}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">{seatRole}</p>
                </div>
              );
            })}
          </div>
        </PortalPanel>

        <PortalPanel>
          <div className="border-b border-white/10 px-5 py-4">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#66a8ff]">Admin Seats</p>
          </div>
          <div className="space-y-4 px-5 py-4">
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Admin Workflow</p>
              <p className="mt-2 text-sm leading-6 text-white/60">
                Assign admins, update roles, and invite new people from the team management area. Use the roster for artist seats and the team page for admin seats.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Admin Seats</p>
                <p className="mt-2 text-2xl font-semibold text-white">{adminSeatMembers}</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Artist Seats</p>
                <p className="mt-2 text-2xl font-semibold text-white">{artistSeatMembers}</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button asChild className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                <Link to="/team">
                  <Users className="mr-2 h-4 w-4" />
                  Manage Admins
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Link to="/enterprise/artists">
                  <Music2 className="mr-2 h-4 w-4" />
                  Open Artists
                </Link>
              </Button>
            </div>
          </div>
        </PortalPanel>
      </div>
    </div>
  );

  const contentBySection = {
    overview: overviewContent,
    catalog: catalogContent,
    qc: qcContent,
    vevo: vevoContent,
    finance: financeContent,
    'oac-request': oacContent,
    team: teamContent,
  };

  return (
    <>
      <EnterpriseShell
        title={sectionTitle}
        subtitle={sectionSubtitle}
        status="Enterprise Portal Online"
        labelName={portalLabelName}
        actions={(
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={loadData}
              variant="outline"
              className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]"
            >
              <RefreshCcw className="mr-2 h-4 w-4" />
              Refresh
            </Button>
            {currentSection === 'vevo' ? (
              <Button onClick={() => setVevoModalOpen(true)} disabled={manualReviewLocked} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                <Plus className="mr-2 h-4 w-4" />
                New Submission
              </Button>
            ) : null}
            {currentSection === 'oac-request' ? (
              <Button onClick={handleOacSubmit} disabled={oacSubmitting || manualReviewLocked} className="bg-[#0070f3] text-white hover:bg-[#328bf6]">
                {oacSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Send Request
              </Button>
            ) : null}
          </div>
        )}
      >
        {loading && !stats && !bankSummary && releases.length === 0 && (teamData?.members?.length || 0) === 0 && (teamData?.invites?.length || 0) === 0 ? (
          <div className="flex min-h-[52vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#66a8ff]" />
          </div>
        ) : error ? (
          <div className="rounded-3xl border border-red-400/20 bg-red-400/10 px-5 py-4 text-sm text-red-100">
            {error}
          </div>
        ) : (
          <>
            <ManualReviewNotice user={user} className="mb-6" />
            {contentBySection[currentSection]}
          </>
        )}
      </EnterpriseShell>

      <VevoSubmissionModal
        open={vevoModalOpen}
        onOpenChange={setVevoModalOpen}
        step={vevoModalStep}
        setStep={setVevoModalStep}
        form={vevoForm}
        setForm={setVevoForm}
        submitting={vevoSubmitting}
        onSubmit={handleVevoSubmit}
      />
    </>
  );
}
