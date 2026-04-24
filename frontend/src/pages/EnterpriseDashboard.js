import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BadgeCheck,
  BarChart3,
  CreditCard,
  DollarSign,
  AlertTriangle,
  FileVideo,
  Image as ImageIcon,
  Loader2,
  Plus,
  Radio,
  RefreshCcw,
  Send,
  UploadCloud,
  Users,
  Wallet,
  Music2,
  Clock3,
  CircleDot,
  ArrowUpRight,
  ArrowDownRight,
  ReceiptText,
  ShieldCheck,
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
import { bankAPI, dashboardAPI, releasesAPI, teamAPI, toolsAPI } from '../lib/api';
import { EnterpriseShell } from '../components/EnterpriseShell';

const sectionMeta = {
  overview: {
    eyebrow: 'Overview',
    title: 'Dashboard Overview',
    subtitle: 'A clean command layer for revenue, catalog health, and live delivery status.',
  },
  catalog: {
    eyebrow: 'Catalog',
    title: 'Catalog Manager',
    subtitle: 'A high-density view of the release library, built for serious day-to-day operations.',
  },
  vevo: {
    eyebrow: 'Video',
    title: 'Vevo & Video Suite',
    subtitle: 'Submission intake for 4K video delivery, thumbnail review, and paid processing.',
  },
  finance: {
    eyebrow: 'Finance',
    title: 'Financial Ledger',
    subtitle: 'Earnings, withdrawals, and receipts in one dark, readable ledger.',
  },
  'oac-request': {
    eyebrow: 'Tools',
    title: 'OAC Request',
    subtitle: 'Route YouTube official artist channel support straight into the admin queue.',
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

function getUniqueLabelCount(releases = [], fallback = 1) {
  const labels = new Set(
    releases
      .map((release) => release?.sublabel_name || release?.label_name || release?.parent_label_name)
      .filter(Boolean)
      .map((value) => String(value).trim())
      .filter(Boolean),
  );
  return labels.size || fallback;
}

function deriveQueueStatus(release = {}) {
  const raw = String(release.status || release.moderation_status || '').toLowerCase();
  const review = String(release.vevo_channel_review_status || '').toLowerCase();
  const payment = String(release.video_distribution_payment_status || release.vevo_channel_payment_status || '').toLowerCase();

  if (raw.includes('reject') || raw.includes('action') || review === 'rejected' || payment === 'failed') return 'Action Required';
  if (raw === 'live' || raw === 'approved' || raw === 'published' || raw === 'exported' || release.video_path || payment === 'paid') return 'Live';
  if (raw === 'pending' || raw === 'processing' || raw === 'owner_review' || raw === 'draft' || review === 'pending' || payment === 'pending') return 'Processing';
  return 'Processing';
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
        <p className="text-[11px] uppercase tracking-[0.36em] text-[#bdbdbd]">{eyebrow}</p>
        <h2 className="mt-2 font-unbounded text-2xl text-white sm:text-3xl">{title}</h2>
        <p className="mt-3 text-sm leading-6 text-white/62">{body}</p>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-3">{action}</div> : null}
    </div>
  );
}

function MetricCard({ label, value, helper, icon: Icon, tone = 'text-white' }) {
  return (
    <Card className="border-[#1f1f1f] bg-[#0a0a0a] text-white shadow-[0_0_0_1px_rgba(255,255,255,0.02)]">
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
    <div className={cn('rounded-[1.75rem] border border-[#1f1f1f] bg-[#0a0a0a] shadow-[0_0_0_1px_rgba(255,255,255,0.02)]', className)}>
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
      <DialogContent className="max-w-4xl border-[#1f1f1f] bg-[#0a0a0a] p-0 text-white">
        <div className="border-b border-[#1f1f1f] px-6 py-5">
          <DialogHeader className="space-y-3 text-left">
            <div>
              <p className="text-[11px] uppercase tracking-[0.36em] text-[#bdbdbd]">New Submission</p>
              <DialogTitle className="mt-2 font-unbounded text-2xl text-white">Vevo & Video Intake</DialogTitle>
            </div>
            <p className="max-w-3xl text-sm leading-6 text-white/60">
              Walk through the same professional submission path every other upload uses, but with a video-first review layer for Vevo and CAO processing.
            </p>
          </DialogHeader>
        </div>

        <div className="grid gap-0 lg:grid-cols-[280px_1fr]">
          <div className="border-b border-[#1f1f1f] bg-black/70 px-6 py-6 lg:border-b-0 lg:border-r">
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
                        active ? 'border-white/20 bg-white text-black' : 'border-white/10 bg-black/70 text-white/70',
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
                <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Step {currentStep.id}</p>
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
                    className="mt-2 border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">ISRC</Label>
                  <Input
                    value={form.isrc}
                    onChange={updateField('isrc')}
                    placeholder="US-TRB-26-00041"
                    className="mt-2 border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Artist</Label>
                  <Input
                    value={form.artist}
                    onChange={updateField('artist')}
                    placeholder="The Record Base Collective"
                    className="mt-2 border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Vevo Channel Reference</Label>
                  <Input
                    value={form.channelReference}
                    onChange={updateField('channelReference')}
                    placeholder="Optional: approved channel ID or topic link"
                    className="mt-2 border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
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
                    <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#c0c0c0]" /> The enterprise intake flow keeps metadata, assets, and approvals inside this portal.</li>
                    <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#c0c0c0]" /> If you already have a draft, you can come back here and continue later.</li>
                    <li className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#c0c0c0]" /> The final review step keeps the submission inside the enterprise workflow.</li>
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
                      2400px is the cleanest target for Vevo and PR reuse, especially if the image might later be reused across partners.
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

        <div className="border-t border-[#1f1f1f] px-6 py-4">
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
                  className="bg-white text-black hover:bg-[#c0c0c0]"
                >
                  Continue
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={onSubmit}
                  disabled={submitting}
                  className="bg-white text-black hover:bg-[#c0c0c0]"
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
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [bankSummary, setBankSummary] = useState(null);
  const [releases, setReleases] = useState([]);
  const [teamData, setTeamData] = useState({ members: [], invites: [] });
  const [error, setError] = useState('');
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

  const currentSection = sectionMeta[section] ? section : 'overview';
  const labelName = user?.label_name || user?.artist_name || 'Enterprise Portal';

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [statsResponse, bankResponse, releaseResponse, teamResponse] = await Promise.all([
        dashboardAPI.getStats(true).catch(() => ({ data: null })),
        bankAPI.getSummary().catch(() => ({ data: null })),
        releasesAPI.getAll(undefined, true).catch(() => ({ data: [] })),
        teamAPI.get().catch(() => ({ data: { members: [], invites: [] } })),
      ]);
      setStats(statsResponse.data || null);
      setBankSummary(bankResponse.data || null);
      setReleases(Array.isArray(releaseResponse.data) ? releaseResponse.data : []);
      setTeamData(teamResponse.data || { members: [], invites: [] });
    } catch (err) {
      console.error('Failed to load enterprise dashboard:', err);
      setError('The portal data could not be loaded right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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

  const totalRevenue = Number(stats?.total_earnings ?? stats?.total_revenue ?? bankSummary?.net_income ?? bankSummary?.bank_balance ?? 0);
  const totalTracks = releases.reduce((sum, release) => sum + Number(release?.tracks?.length || 0), 0);
  const totalVideos = releases.filter((release) => (release.distribution_mode || '').toLowerCase() === 'video' || release.video_path).length;
  const liveAssets = totalTracks + totalVideos;
  const activeLabels = getUniqueLabelCount(releases, 1);
  const verifiedBadge = user?.vevo_verified || stats?.video_distribution_enabled || stats?.vevo_verified
    ? 'Vevo Certified'
    : 'Vevo Pending';

  const releaseQueueCount = recentSubmissions.length;
  const activeMembers = Array.isArray(teamData.members) ? teamData.members.length : 0;
  const pendingInvites = Array.isArray(teamData.invites) ? teamData.invites.length : 0;
  const teamSeatCap = Number(user?.team_seat_limit || user?.seat_limit || user?.max_team_seats || 0);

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

  const sectionTitle = sectionMeta[currentSection].title;
  const sectionSubtitle = sectionMeta[currentSection].subtitle;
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

  const overviewContent = (
    <div className="space-y-6">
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
          tone="text-[#c0c0c0]"
        />
        <MetricCard
          label="Active Labels"
          value={String(activeLabels)}
          helper="Sub-entities currently active under this portal."
          icon={Users}
          tone="text-[#c0c0c0]"
        />
        <Card className="border-[#1f1f1f] bg-[#0a0a0a] text-white">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-white/60">
              <BadgeCheck className="h-4 w-4 text-emerald-300" />
              Verification Status
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-end justify-between gap-4">
            <div>
              <div className="text-3xl font-semibold text-white">{verifiedBadge}</div>
              <p className="mt-2 text-sm leading-6 text-white/55">Vevo and platform verification posture.</p>
            </div>
            <Badge className={verifiedBadge === 'Vevo Certified' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}>
              {verifiedBadge === 'Vevo Certified' ? 'Live' : 'Pending'}
            </Badge>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <PortalPanel className="overflow-hidden">
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">30 Day Trend</p>
                <h3 className="mt-2 font-unbounded text-xl text-white">Streams and revenue movement</h3>
              </div>
              <Badge className="border-white/10 bg-white/[0.04] text-white/70">Last 30 days</Badge>
            </div>
          </div>
          <div className="h-[340px] px-4 py-6">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="portalRevenueGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#c0c0c0" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#c0c0c0" stopOpacity={0} />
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
                  itemStyle={{ color: '#c0c0c0' }}
                  formatter={(value) => [formatMoney(value), 'Revenue']}
                />
                <Area
                  type="monotone"
                  dataKey="earnings"
                  stroke="#c0c0c0"
                  strokeWidth={2.25}
                  fill="url(#portalRevenueGradient)"
                  dot={{ fill: '#c0c0c0', strokeWidth: 0, r: 3 }}
                  activeDot={{ r: 6, fill: '#ffffff', stroke: '#c0c0c0', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </PortalPanel>

        <div className="space-y-4">
          <PortalPanel>
            <div className="border-b border-[#1f1f1f] px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Portal Health</p>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.22em] text-white/45">Pending Review</p>
                <p className="mt-2 text-2xl font-semibold text-white">{stats?.pending_releases ?? recentSubmissions.filter((row) => row.status !== 'Live').length}</p>
                <p className="mt-2 text-sm text-white/55">Current items waiting on delivery or approval.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.22em] text-white/45">Team Seats</p>
                <p className="mt-2 text-2xl font-semibold text-white">
                  {activeMembers}/{teamSeatCap || 'Unset'}
                </p>
                <p className="mt-2 text-sm text-white/55">
                  {pendingInvites} invite{pendingInvites === 1 ? '' : 's'} waiting on review.
                </p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.22em] text-white/45">Portal Mode</p>
                <p className="mt-2 text-2xl font-semibold text-white">Elite</p>
                <p className="mt-2 text-sm text-white/55">Pure black UI with silver glows and locked access.</p>
              </div>
            </div>
          </PortalPanel>

          <PortalPanel>
            <div className="border-b border-[#1f1f1f] px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Quick Links</p>
            </div>
            <div className="grid gap-3 px-5 py-4">
              <Button asChild className="justify-start border border-white/10 bg-white text-black hover:bg-[#c0c0c0]">
                <Link to="/enterprise/upload">
                  <UploadCloud className="mr-2 h-4 w-4" />
                  Open Enterprise Upload
                </Link>
              </Button>
              <Button asChild variant="outline" className="justify-start border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Link to="/enterprise/dashboard/team">
                  <Users className="mr-2 h-4 w-4" />
                  Open Team & Seats
                </Link>
              </Button>
            </div>
          </PortalPanel>
        </div>
      </div>

      <PortalPanel>
        <div className="border-b border-[#1f1f1f] px-6 py-5">
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Recent Submissions</p>
          <h3 className="mt-2 font-unbounded text-xl text-white">Queue of the last five uploads</h3>
        </div>
        <div className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-[#1f1f1f] hover:bg-transparent">
                <TableHead className="pl-6 text-white/50">Release</TableHead>
                <TableHead className="text-white/50">Type</TableHead>
                <TableHead className="text-white/50">Submitted</TableHead>
                <TableHead className="text-white/50">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentSubmissions.length === 0 ? (
                <TableRow className="border-[#1f1f1f]">
                  <TableCell colSpan={4} className="py-16 text-center text-white/50">
                    No submissions are available yet.
                  </TableCell>
                </TableRow>
              ) : recentSubmissions.map((row) => (
                <TableRow key={row.id} className="border-[#1f1f1f] hover:bg-white/[0.03]">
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
          <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
            <Link to="/enterprise/upload">
              <UploadCloud className="mr-2 h-4 w-4" />
              Open Enterprise Upload
            </Link>
          </Button>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="All Releases" value={String(releases.length)} helper="Total items in the portal catalog." icon={Music2} tone="text-[#c0c0c0]" />
        <MetricCard label="Audio Tracks" value={String(totalTracks)} helper="Tracks represented across the catalog." icon={AudioIcon} tone="text-[#c0c0c0]" />
        <MetricCard label="Video Items" value={String(totalVideos)} helper="Music videos and VEVO-ready assets." icon={FileVideo} tone="text-[#c0c0c0]" />
        <MetricCard label="Active Labels" value={String(activeLabels)} helper="Sub-label entities grouped under the portal." icon={Users} tone="text-[#c0c0c0]" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <PortalPanel>
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Enterprise Standard</p>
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
              <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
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
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Library Snapshot</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Newest releases</h3>
          </div>
          <div className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-[#1f1f1f] hover:bg-transparent">
                  <TableHead className="pl-6 text-white/50">Title</TableHead>
                  <TableHead className="text-white/50">Type</TableHead>
                  <TableHead className="text-white/50">Updated</TableHead>
                  <TableHead className="text-white/50">State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {releaseOptions.slice(0, 6).length === 0 ? (
                  <TableRow className="border-[#1f1f1f]">
                    <TableCell colSpan={4} className="py-16 text-center text-white/50">No catalog items yet.</TableCell>
                  </TableRow>
                ) : releaseOptions.slice(0, 6).map((release) => {
                  const status = deriveQueueStatus(release);
                  return (
                    <TableRow key={release.id} className="border-[#1f1f1f] hover:bg-white/[0.03]">
                      <TableCell className="pl-6">
                        <div className="font-medium text-white">{release.title || 'Untitled Release'}</div>
                        <div className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">
                          {Array.isArray(release.primary_artists) && release.primary_artists.length ? release.primary_artists.join(', ') : release.label_name || 'Unknown'}
                        </div>
                      </TableCell>
                      <TableCell className="text-white/70">{deriveAssetType(release)}</TableCell>
                      <TableCell className="text-white/70">{formatDate(release.updated_at || release.created_at)}</TableCell>
                      <TableCell><GlowingStatus status={status} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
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
          <Button onClick={() => setVevoModalOpen(true)} className="bg-white text-black hover:bg-[#c0c0c0]">
            <Plus className="mr-2 h-4 w-4" />
            New Submission
          </Button>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="Video Queue" value={String(videoReleases.length)} helper="Current video-focused releases in play." icon={FileVideo} tone="text-[#c0c0c0]" />
        <MetricCard label="Ready for Review" value={String(videoReleases.filter((release) => deriveQueueStatus(release) === 'Processing').length)} helper="Items waiting on assets or approval." icon={Clock3} tone="text-amber-300" />
        <MetricCard label="Action Required" value={String(videoReleases.filter((release) => deriveQueueStatus(release) === 'Action Required').length)} helper="Needs attention before delivery." icon={AlertTriangle} tone="text-red-300" />
        <MetricCard label="Verified Status" value={verifiedBadge} helper="Your current Vevo posture in the portal." icon={BadgeCheck} tone="text-emerald-300" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Submission Queue</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Recent video deliveries</h3>
          </div>
          <div className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-[#1f1f1f] hover:bg-transparent">
                  <TableHead className="pl-6 text-white/50">Title</TableHead>
                  <TableHead className="text-white/50">ISRC</TableHead>
                  <TableHead className="text-white/50">Submitted</TableHead>
                  <TableHead className="text-white/50">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {videoReleases.length === 0 ? (
                  <TableRow className="border-[#1f1f1f]">
                    <TableCell colSpan={4} className="py-16 text-center text-white/50">No video submissions yet.</TableCell>
                  </TableRow>
                ) : videoReleases.map((release) => (
                  <TableRow key={release.id} className="border-[#1f1f1f] hover:bg-white/[0.03]">
                    <TableCell className="pl-6">
                      <div className="font-medium text-white">{release.title || 'Untitled Release'}</div>
                      <div className="mt-1 text-xs uppercase tracking-[0.18em] text-white/35">
                        {Array.isArray(release.primary_artists) && release.primary_artists.length ? release.primary_artists.join(', ') : release.label_name || 'Unknown'}
                      </div>
                    </TableCell>
                    <TableCell className="text-white/70">{release.isrc || 'Distributor generated'}</TableCell>
                    <TableCell className="text-white/70">{formatDate(release.updated_at || release.created_at)}</TableCell>
                    <TableCell><GlowingStatus status={deriveQueueStatus(release)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </PortalPanel>

        <div className="space-y-4">
          <PortalPanel>
            <div className="border-b border-[#1f1f1f] px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Video Rules</p>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <div className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-[#c0c0c0]" />
                  <p className="font-medium text-white">4K master required</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">Upload the main video first, then the thumbnail or PR photo.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-[#c0c0c0]" />
                  <p className="font-medium text-white">2400px asset target</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">The thumbnail / PR photo should be the highest quality version you have on hand.</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#c0c0c0]" />
                  <p className="font-medium text-white">$40 review fee</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">The final step keeps release review and payment inside the enterprise path.</p>
              </div>
            </div>
          </PortalPanel>

          <Button onClick={() => setVevoModalOpen(true)} className="h-12 w-full bg-white text-black hover:bg-[#c0c0c0]">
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
        <MetricCard label="Net Income" value={formatMoney(bankSummary?.net_income ?? totalRevenue)} helper="Net income from earnings and transactions." icon={ArrowUpRight} tone="text-[#c0c0c0]" />
        <MetricCard label="Receipts" value={String((bankSummary?.transactions || bankSummary?.transaction_history || []).length)} helper="Recent transaction and receipt records." icon={ReceiptText} tone="text-[#c0c0c0]" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Ledger</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Recent financial activity</h3>
          </div>
          <div className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-[#1f1f1f] hover:bg-transparent">
                  <TableHead className="pl-6 text-white/50">Date</TableHead>
                  <TableHead className="text-white/50">Type</TableHead>
                  <TableHead className="text-white/50">Source</TableHead>
                  <TableHead className="text-white/50 text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledgerRows.length === 0 ? (
                  <TableRow className="border-[#1f1f1f]">
                    <TableCell colSpan={4} className="py-16 text-center text-white/50">No ledger entries available.</TableCell>
                  </TableRow>
                ) : ledgerRows.map((row) => (
                  <TableRow key={row.id} className="border-[#1f1f1f] hover:bg-white/[0.03]">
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
          <div className="border-b border-[#1f1f1f] px-5 py-4">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Payout Profile</p>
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
        eyebrow={sectionEyebrow}
        title={sectionTitle}
        body={sectionSubtitle}
        action={(
          <Button onClick={handleOacSubmit} disabled={oacSubmitting} className="bg-white text-black hover:bg-[#c0c0c0]">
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
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Request Form</p>
            <h3 className="mt-2 font-unbounded text-xl text-white">Notify the CAO queue</h3>
          </div>
          <div className="space-y-4 px-6 py-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Release</Label>
                <Select value={oacForm.releaseId} onValueChange={(value) => setOacForm((current) => ({ ...current, releaseId: value }))}>
                  <SelectTrigger className="mt-2 border-[#1f1f1f] bg-black/70 text-white">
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
                  className="mt-2 border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
                />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Topic Link</Label>
                <Input
                  value={oacForm.topicLink}
                  onChange={(event) => setOacForm((current) => ({ ...current, topicLink: event.target.value }))}
                  placeholder="https://youtube.com/channel/..."
                  className="mt-2 border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs uppercase tracking-[0.25em] text-white/55">Optional Notes</Label>
              <Textarea
                value={oacForm.details}
                onChange={(event) => setOacForm((current) => ({ ...current, details: event.target.value }))}
                placeholder="Add any notes for the admin queue..."
                className="mt-2 min-h-[120px] border-[#1f1f1f] bg-black/70 text-white placeholder:text-white/30"
              />
            </div>
          </div>
        </PortalPanel>

        <div className="space-y-4">
          <PortalPanel>
            <div className="border-b border-[#1f1f1f] px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Process</p>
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
                <p className="text-sm font-medium text-white">3. Submit to admin queue</p>
                <p className="mt-2 text-sm leading-6 text-white/60">The request is routed directly into the review queue and an alert is sent.</p>
              </div>
            </div>
          </PortalPanel>

          <PortalPanel>
            <div className="border-b border-[#1f1f1f] px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Recent Releases</p>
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
        title="Enterprise Team & Seats"
        body="Enterprise is its own workspace. Use this area to manage team seats, artist seats, and roster access without falling back to the general label workflow."
        action={(
          <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
            <Link to="/enterprise/artists">
              <Users className="mr-2 h-4 w-4" />
              Open Artist Seat
            </Link>
          </Button>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <MetricCard label="Members" value={String(activeMembers)} helper="Seats currently in use." icon={Users} tone="text-[#c0c0c0]" />
        <MetricCard label="Invites" value={String(pendingInvites)} helper="Pending invitations waiting to be accepted." icon={Send} tone="text-amber-300" />
        <MetricCard label="Artist Seats" value={String(artistSeatMembers)} helper="Team members assigned to artist seat workflow." icon={Music2} tone="text-emerald-300" />
        <MetricCard label="Portal Access" value={user?.enterprise_portal_enabled ? 'Enabled' : 'Pending'} helper="Enterprise portal access status for the signed-in user." icon={BadgeCheck} tone="text-[#c0c0c0]" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <PortalPanel>
          <div className="border-b border-[#1f1f1f] px-6 py-5">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Preview</p>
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
          <div className="border-b border-[#1f1f1f] px-5 py-4">
            <p className="text-[11px] uppercase tracking-[0.32em] text-[#bdbdbd]">Artist Seat</p>
          </div>
          <div className="space-y-4 px-5 py-4">
            <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
              <p className="text-xs uppercase tracking-[0.24em] text-white/45">Roster Workflow</p>
              <p className="mt-2 text-sm leading-6 text-white/60">
                Enterprise users can open the roster, assign an artist seat, and attach releases to saved artists from the same portal.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Artist Seats</p>
                <p className="mt-2 text-2xl font-semibold text-white">{artistSeatMembers}</p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-black/60 p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-white/45">Team Admins</p>
                <p className="mt-2 text-2xl font-semibold text-white">{adminSeatMembers}</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button asChild className="bg-white text-black hover:bg-[#c0c0c0]">
                <Link to="/enterprise/artists">
                  <Users className="mr-2 h-4 w-4" />
                  Open Artists
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
                <Link to="/enterprise/upload">
                  <Music2 className="mr-2 h-4 w-4" />
                  Assign in Upload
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
        status="Elite Portal Online"
        labelName={labelName}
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
              <Button onClick={() => setVevoModalOpen(true)} className="bg-white text-black hover:bg-[#c0c0c0]">
                <Plus className="mr-2 h-4 w-4" />
                New Submission
              </Button>
            ) : null}
            {currentSection === 'oac-request' ? (
              <Button onClick={handleOacSubmit} disabled={oacSubmitting} className="bg-white text-black hover:bg-[#c0c0c0]">
                {oacSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Send Request
              </Button>
            ) : null}
          </div>
        )}
      >
        {loading ? (
          <div className="flex min-h-[52vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#c0c0c0]" />
          </div>
        ) : error ? (
          <div className="rounded-3xl border border-red-400/20 bg-red-400/10 px-5 py-4 text-sm text-red-100">
            {error}
          </div>
        ) : (
          contentBySection[currentSection]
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

function AudioIcon(props) {
  return <Music2 {...props} />;
}
