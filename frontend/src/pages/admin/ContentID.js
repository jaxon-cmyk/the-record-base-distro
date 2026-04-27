import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BadgeCheck,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Link2,
  Mail,
  Search,
  ShieldCheck,
  Sparkles,
  Youtube,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { toast } from '../../components/ui/sonner';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../../components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table';

const statusStyles = {
  CLEARING: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  WHITELISTED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  DISPUTE_RESOLVED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
};

const typeStyles = {
  whitelist: 'border-white/10 bg-white/[0.04] text-white/70',
  dispute: 'border-[#0070f3]/20 bg-[#0070f3]/10 text-[#9fc3ff]',
};

const filterOptions = [
  { value: 'pending', label: 'Pending' },
  { value: 'all', label: 'All' },
  { value: 'whitelist', label: 'Whitelist' },
  { value: 'dispute', label: 'Disputes' },
  { value: 'resolved', label: 'Resolved' },
];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function getReleaseLabel(release) {
  if (!release) return 'No release linked';
  const ownerLabel = release.owner_name || release.label_name || release.artist_name || release.owner_email;
  return ownerLabel ? `${release.title || 'Untitled release'} • ${ownerLabel}` : (release.title || 'Untitled release');
}

function flattenReleaseOptions(sections) {
  if (!Array.isArray(sections)) return [];
  if (sections.length > 0 && !Array.isArray(sections[0]?.groups) && !Array.isArray(sections[0]?.releases)) {
    return sections.map((release) => ({
      id: release.id,
      label: getReleaseLabel({
        title: release.title,
        owner_name: release.owner_name,
        label_name: release.label_name,
        artist_name: release.artist_name,
        owner_email: release.owner_email,
      }),
      title: release.title,
      owner_name: release.owner_name,
      label_name: release.label_name,
      owner_email: release.owner_email,
    }));
  }

  const options = [];
  (sections || []).forEach((section) => {
    (section?.groups || []).forEach((group) => {
      (group?.releases || []).forEach((release) => {
        options.push({
          id: release.id,
          label: getReleaseLabel({
            title: release.title,
            owner_name: release.owner_name,
            label_name: release.label_name,
            artist_name: release.artist_name,
            owner_email: release.owner_email,
          }),
          title: release.title,
          owner_name: release.owner_name,
          label_name: release.label_name,
          owner_email: release.owner_email,
        });
      });
    });
  });
  return options;
}

export default function AdminContentID() {
  const [items, setItems] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [releaseSections, setReleaseSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [releasesLoading, setReleasesLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('pending');
  const [workingId, setWorkingId] = useState('');
  const [generatedPacket, setGeneratedPacket] = useState(null);
  const [whitelistForm, setWhitelistForm] = useState({
    channel_url: '',
    label_name: '',
    label_email: '',
    release_id: '',
    notes: '',
    processing_target: 'manual_admin_hub',
  });
  const [disputeForm, setDisputeForm] = useState({
    video_url: '',
    claim_id: '',
    release_id: '',
    label_name: '',
    label_email: '',
    evidence_notes: '',
  });

  const releaseOptions = useMemo(() => flattenReleaseOptions(releaseSections), [releaseSections]);

  const loadCenter = useCallback(async () => {
    setLoading(true);
    setReleasesLoading(true);
    setError('');
    try {
      const [centerResponse, releaseResponse] = await Promise.all([
        adminAPI.getYoutubeResolutionCenter(),
        adminAPI.getYoutubeReleaseOptions(),
      ]);
      setItems(Array.isArray(centerResponse.data?.items) ? centerResponse.data.items : []);
      setAuditLog(Array.isArray(centerResponse.data?.audit_log) ? centerResponse.data.audit_log : []);
      setReleaseSections(Array.isArray(releaseResponse.data?.items) ? releaseResponse.data.items : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load the Content ID Resolution Center.');
    } finally {
      setLoading(false);
      setReleasesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCenter();
  }, [loadCenter]);

  const stats = useMemo(() => {
    const values = {
      pending: 0,
      whitelist: 0,
      dispute: 0,
      resolved: 0,
    };
    items.forEach((item) => {
      const status = (item.status || '').toUpperCase();
      const type = (item.type || '').toLowerCase();
      if (status === 'CLEARING') values.pending += 1;
      if (type === 'whitelist') values.whitelist += 1;
      if (type === 'dispute') values.dispute += 1;
      if (status !== 'CLEARING') values.resolved += 1;
    });
    return values;
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      const status = (item.status || '').toUpperCase();
      const type = (item.type || '').toLowerCase();
      if (activeFilter === 'pending' && status !== 'CLEARING') return false;
      if (activeFilter === 'resolved' && status === 'CLEARING') return false;
      if (activeFilter === 'whitelist' && type !== 'whitelist') return false;
      if (activeFilter === 'dispute' && type !== 'dispute') return false;
      if (!query) return true;
      const haystack = [
        item.channel_url,
        item.video_url,
        item.claim_id,
        item.label_name,
        item.label_email,
        item.release?.title,
        item.release?.owner_name,
        item.release?.owner_email,
        item.processing_target,
        item.notes,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [activeFilter, items, search]);

  const handleCreateWhitelist = async (event) => {
    event.preventDefault();
    setError('');
    setWorkingId('whitelist');
    try {
      await adminAPI.createYoutubeWhitelistRequest({
        ...whitelistForm,
        release_id: whitelistForm.release_id || undefined,
        label_name: whitelistForm.label_name || undefined,
        label_email: whitelistForm.label_email || undefined,
        notes: whitelistForm.notes || undefined,
      });
      toast.success('Whitelist request added to the Content ID queue.');
      setWhitelistForm({
        channel_url: '',
        label_name: '',
        label_email: '',
        release_id: '',
        notes: '',
        processing_target: 'manual_admin_hub',
      });
      await loadCenter();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not add the whitelist request.');
    } finally {
      setWorkingId('');
    }
  };

  const handleCreateDispute = async (event) => {
    event.preventDefault();
    setError('');
    setWorkingId('dispute');
    try {
      await adminAPI.createYoutubeDisputeRequest({
        ...disputeForm,
        release_id: disputeForm.release_id,
        label_name: disputeForm.label_name || undefined,
        label_email: disputeForm.label_email || undefined,
        evidence_notes: disputeForm.evidence_notes || undefined,
      });
      toast.success('Dispute added to the Content ID queue.');
      setDisputeForm({
        video_url: '',
        claim_id: '',
        release_id: '',
        label_name: '',
        label_email: '',
        evidence_notes: '',
      });
      await loadCenter();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not add the dispute.');
    } finally {
      setWorkingId('');
    }
  };

  const handleGeneratePacket = async (item) => {
    if (!item?.id) return;
    setWorkingId(item.id);
    setError('');
    try {
      const { data } = await adminAPI.generateYoutubeReleaseOfClaim(item.id);
      setGeneratedPacket({
        caseId: item.id,
        ...data?.packet,
      });
      const copyText = data?.packet?.body || '';
      if (copyText && navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyText);
        toast.success('Release packet copied to clipboard.');
      } else {
        toast.success('Release packet generated.');
      }
      await loadCenter();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not generate the release packet.');
    } finally {
      setWorkingId('');
    }
  };

  const handleResolve = async (item) => {
    if (!item?.id) return;
    setWorkingId(item.id);
    setError('');
    try {
      const nextStatus = item.type === 'whitelist' ? 'WHITELISTED' : 'DISPUTE_RESOLVED';
      await adminAPI.resolveYoutubeResolutionCase(item.id, {
        status: nextStatus,
        notes: item.type === 'whitelist' ? 'Approved from the Content ID queue.' : 'Claim released from the Content ID queue.',
      });
      toast.success(item.type === 'whitelist' ? 'Whitelist marked as cleared.' : 'Dispute resolved and label notified.');
      await loadCenter();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not resolve the case.');
    } finally {
      setWorkingId('');
    }
  };

  const handleCopyPacket = async () => {
    if (!generatedPacket?.body) return;
    try {
      await navigator.clipboard.writeText(generatedPacket.body);
      toast.success('Packet copied.');
    } catch {
      toast.error('Could not copy the packet text.');
    }
  };

  const handleCopyPacketMailto = async () => {
    if (!generatedPacket?.mailto_url) return;
    try {
      await navigator.clipboard.writeText(generatedPacket.mailto_url);
      toast.success('Mailto link copied.');
    } catch {
      toast.error('Could not copy the mailto link.');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(0,112,243,0.18),transparent_28%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-6 sm:p-8 lg:p-10">
          <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#0070f3]/20 blur-3xl" />
          <div className="absolute -bottom-20 left-24 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="relative"
          >
            <div className="flex flex-wrap items-center gap-3">
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                <ShieldCheck className="mr-2 h-3.5 w-3.5" />
                Content ID
              </Badge>
              <Badge className="border-white/10 bg-white/[0.04] text-white/70">
                {stats.pending} pending
              </Badge>
              <Badge className="border-white/10 bg-white/[0.04] text-white/70">
                {stats.whitelist} whitelist requests
              </Badge>
              <Badge className="border-white/10 bg-white/[0.04] text-white/70">
                {stats.dispute} disputes
              </Badge>
            </div>
            <h1 className="mt-4 font-unbounded text-3xl font-bold text-white sm:text-4xl">
              Content ID Resolution Center
            </h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-white/70 sm:text-base">
              Add channel whitelist requests, file a dispute when a claim lands, and clear the queue with a
              one-click release packet that the CAO or compliance team can push through right away.
            </p>
          </motion.div>
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Pending', value: stats.pending, tone: 'text-amber-300' },
            { label: 'Whitelists', value: stats.whitelist, tone: 'text-emerald-300' },
            { label: 'Disputes', value: stats.dispute, tone: 'text-sky-300' },
            { label: 'Resolved', value: stats.resolved, tone: 'text-violet-300' },
          ].map((card) => (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-white/10 bg-surface p-5"
            >
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">{card.label}</p>
              <p className={`font-unbounded text-2xl ${card.tone}`}>{card.value}</p>
            </motion.div>
          ))}
        </div>

        <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,1.6fr)_minmax(380px,0.9fr)]">
          <div className="space-y-8">
            <Card className="border-white/10 bg-surface">
              <CardHeader className="border-b border-white/10">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <CardTitle className="text-white">Global Queue</CardTitle>
                    <CardDescription className="text-gray-400">
                      All pending whitelist requests and disputes live here until the team clears them.
                    </CardDescription>
                  </div>
                  <div className="relative w-full lg:max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                    <Input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search channel, video, claim ID, release, or label..."
                      className="pl-10 bg-black/20 border-white/10 text-white"
                    />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {filterOptions.map((option) => (
                    <Button
                      key={option.value}
                      type="button"
                      variant={activeFilter === option.value ? 'default' : 'outline'}
                      onClick={() => setActiveFilter(option.value)}
                      className={activeFilter === option.value
                        ? 'bg-[#0070f3] text-white hover:bg-[#328bf6]'
                        : 'border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]'}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {loading ? (
                  <div className="flex items-center justify-center py-24">
                    <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="px-6 py-12 text-center text-gray-400">
                    Nothing matched the current filter.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10 hover:bg-transparent">
                        <TableHead className="text-gray-400">Type</TableHead>
                        <TableHead className="text-gray-400">Asset</TableHead>
                        <TableHead className="text-gray-400">Release</TableHead>
                        <TableHead className="text-gray-400">Status</TableHead>
                        <TableHead className="text-gray-400">Updated</TableHead>
                        <TableHead className="text-right text-gray-400">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredItems.map((item) => {
                        const isWhitelist = item.type === 'whitelist';
                        const isResolved = (item.status || '').toUpperCase() !== 'CLEARING';
                        const badgeClass = statusStyles[(item.status || '').toUpperCase()] || statusStyles.CLEARING;
                        return (
                          <TableRow key={item.id} className="border-white/10 hover:bg-white/[0.02]">
                            <TableCell className="align-top">
                              <Badge className={typeStyles[item.type] || typeStyles.dispute}>
                                {item.type_label || (isWhitelist ? 'Whitelist Request' : 'Dispute')}
                              </Badge>
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="space-y-1">
                                <p className="text-white font-medium">
                                  {isWhitelist ? (item.channel_url || 'Unknown channel') : (item.video_url || 'Unknown video')}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {isWhitelist ? 'Channel URL' : `Claim ID: ${item.claim_id || 'N/A'}`}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="space-y-1">
                                <p className="text-white/90">
                                  {item.release?.title || item.release_title || 'No release linked'}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {item.release?.owner_name || item.release?.owner_email || item.label_email || item.label_name || 'No owner linked'}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge className={badgeClass}>{item.status_label || item.status}</Badge>
                            </TableCell>
                            <TableCell className="align-top text-sm text-gray-400">
                              {formatDate(item.updated_at || item.created_at)}
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="flex flex-wrap justify-end gap-2">
                                {!isResolved && item.type === 'dispute' && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleGeneratePacket(item)}
                                    disabled={workingId === item.id}
                                    className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]"
                                  >
                                    {workingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                                    Packet
                                  </Button>
                                )}
                                {!isResolved && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => handleResolve(item)}
                                    disabled={workingId === item.id}
                                    className="bg-emerald-500 text-white hover:bg-emerald-600"
                                  >
                                    {workingId === item.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-2 h-4 w-4" />}
                                    {item.type === 'whitelist' ? 'Mark Whitelisted' : 'Resolve'}
                                  </Button>
                                )}
                                {item.type === 'dispute' && item.video_url && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="text-gray-300 hover:bg-white/[0.06] hover:text-white"
                                    onClick={() => window.open(item.video_url, '_blank', 'noopener,noreferrer')}
                                  >
                                    <ExternalLink className="mr-2 h-4 w-4" />
                                    Open
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            {generatedPacket && (
              <Card className="border-[#0070f3]/20 bg-[#0070f3]/5">
                <CardHeader>
                  <CardTitle className="text-white flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-[#66a8ff]" />
                    Release Packet Generated
                  </CardTitle>
                  <CardDescription className="text-gray-400">
                    Copy this packet into email or use the mailto link when sending the release of claim.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Subject</p>
                    <p className="text-white">{generatedPacket.subject}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Body</p>
                    <pre className="whitespace-pre-wrap text-sm text-gray-300">{generatedPacket.body}</pre>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Button onClick={handleCopyPacket} className="bg-white text-black hover:bg-white/90">
                      <Copy className="mr-2 h-4 w-4" />
                      Copy Text
                    </Button>
                    <Button onClick={handleCopyPacketMailto} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                      <Mail className="mr-2 h-4 w-4" />
                      Copy Mailto
                    </Button>
                    {generatedPacket.mailto_url && (
                      <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                        <a href={generatedPacket.mailto_url}>
                          <Link2 className="mr-2 h-4 w-4" />
                          Open Email Draft
                        </a>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-8">
            <Card className="border-white/10 bg-surface sticky top-24">
              <CardHeader>
                <CardTitle className="text-white">Add a Case</CardTitle>
                <CardDescription className="text-gray-400">
                  Create a whitelist request or a dispute from the same admin hub.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="whitelist" className="w-full">
                  <TabsList className="grid w-full grid-cols-2 bg-white/[0.04]">
                    <TabsTrigger value="whitelist">Whitelist</TabsTrigger>
                    <TabsTrigger value="dispute">Dispute</TabsTrigger>
                  </TabsList>

                  <TabsContent value="whitelist" className="mt-4">
                    <form onSubmit={handleCreateWhitelist} className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="channel-url" className="text-gray-300">YouTube Channel URL</Label>
                        <Input
                          id="channel-url"
                          value={whitelistForm.channel_url}
                          onChange={(event) => setWhitelistForm((current) => ({ ...current, channel_url: event.target.value }))}
                          placeholder="https://www.youtube.com/@labelname"
                          className="bg-black/20 border-white/10 text-white"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label className="text-gray-300">Label Name</Label>
                          <Input
                            value={whitelistForm.label_name}
                            onChange={(event) => setWhitelistForm((current) => ({ ...current, label_name: event.target.value }))}
                            placeholder="Optional"
                            className="bg-black/20 border-white/10 text-white"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-gray-300">Label Email</Label>
                          <Input
                            type="email"
                            value={whitelistForm.label_email}
                            onChange={(event) => setWhitelistForm((current) => ({ ...current, label_email: event.target.value }))}
                            placeholder="Optional"
                            className="bg-black/20 border-white/10 text-white"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-gray-300">Linked Release</Label>
                        <Select
                          value={whitelistForm.release_id}
                          onValueChange={(value) => setWhitelistForm((current) => ({ ...current, release_id: value }))}
                        >
                          <SelectTrigger className="bg-black/20 border-white/10 text-white">
                            <SelectValue placeholder={releasesLoading ? 'Loading releases...' : 'Optional release link'} />
                          </SelectTrigger>
                          <SelectContent>
                            {releaseOptions.map((release) => (
                              <SelectItem key={release.id} value={release.id}>
                                {release.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-gray-300">Processing Target</Label>
                        <Select
                          value={whitelistForm.processing_target}
                          onValueChange={(value) => setWhitelistForm((current) => ({ ...current, processing_target: value }))}
                        >
                          <SelectTrigger className="bg-black/20 border-white/10 text-white">
                            <SelectValue placeholder="Choose a destination" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="manual_admin_hub">Manual Admin Hub</SelectItem>
                            <SelectItem value="content_id_partner">Content ID Partner</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-gray-300">Notes</Label>
                        <Textarea
                          value={whitelistForm.notes}
                          onChange={(event) => setWhitelistForm((current) => ({ ...current, notes: event.target.value }))}
                          placeholder="Optional context for the Content ID team."
                          className="min-h-24 bg-black/20 border-white/10 text-white"
                        />
                      </div>
                      <Button
                        type="submit"
                        disabled={workingId === 'whitelist' || !whitelistForm.channel_url.trim()}
                        className="w-full bg-[#0070f3] text-white hover:bg-[#328bf6]"
                      >
                        {workingId === 'whitelist' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Youtube className="mr-2 h-4 w-4" />}
                        Add Whitelist Request
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="dispute" className="mt-4">
                    <form onSubmit={handleCreateDispute} className="space-y-4">
                      <div className="space-y-2">
                        <Label className="text-gray-300">Claimed Video URL</Label>
                        <Input
                          value={disputeForm.video_url}
                          onChange={(event) => setDisputeForm((current) => ({ ...current, video_url: event.target.value }))}
                          placeholder="https://www.youtube.com/watch?v=..."
                          className="bg-black/20 border-white/10 text-white"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label className="text-gray-300">Claim ID</Label>
                          <Input
                            value={disputeForm.claim_id}
                            onChange={(event) => setDisputeForm((current) => ({ ...current, claim_id: event.target.value }))}
                            placeholder="YouTube Studio claim ID"
                            className="bg-black/20 border-white/10 text-white"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-gray-300">Evidence Release</Label>
                          <Select
                            value={disputeForm.release_id}
                            onValueChange={(value) => setDisputeForm((current) => ({ ...current, release_id: value }))}
                          >
                            <SelectTrigger className="bg-black/20 border-white/10 text-white">
                              <SelectValue placeholder={releasesLoading ? 'Loading releases...' : 'Choose a release'} />
                            </SelectTrigger>
                            <SelectContent>
                              {releaseOptions.map((release) => (
                                <SelectItem key={release.id} value={release.id}>
                                  {release.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label className="text-gray-300">Label Name</Label>
                          <Input
                            value={disputeForm.label_name}
                            onChange={(event) => setDisputeForm((current) => ({ ...current, label_name: event.target.value }))}
                            placeholder="Optional"
                            className="bg-black/20 border-white/10 text-white"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-gray-300">Label Email</Label>
                          <Input
                            type="email"
                            value={disputeForm.label_email}
                            onChange={(event) => setDisputeForm((current) => ({ ...current, label_email: event.target.value }))}
                            placeholder="Optional"
                            className="bg-black/20 border-white/10 text-white"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-gray-300">Evidence Notes</Label>
                        <Textarea
                          value={disputeForm.evidence_notes}
                          onChange={(event) => setDisputeForm((current) => ({ ...current, evidence_notes: event.target.value }))}
                          placeholder="Add context for the claim review."
                          className="min-h-24 bg-black/20 border-white/10 text-white"
                        />
                      </div>
                      <Button
                        type="submit"
                        disabled={workingId === 'dispute' || !disputeForm.video_url.trim() || !disputeForm.claim_id.trim() || !disputeForm.release_id}
                        className="w-full bg-white text-black hover:bg-white/90"
                      >
                        {workingId === 'dispute' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                        Create Dispute
                      </Button>
                    </form>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-surface">
              <CardHeader>
                <CardTitle className="text-white">Audit Log</CardTitle>
                <CardDescription className="text-gray-400">
                  Every whitelist, packet generation, and resolution is tracked here.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {auditLog.length === 0 ? (
                  <p className="text-sm text-gray-400">No Content ID activity yet.</p>
                ) : (
                  auditLog.map((entry) => (
                    <div key={entry.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-white">{entry.subject || entry.log_line || 'Audit event'}</p>
                          <p className="mt-1 text-xs uppercase tracking-[0.2em] text-gray-500">
                            {entry.action || 'ACTION'} • {entry.seat_title || entry.actor_name || 'Admin'}
                          </p>
                        </div>
                        <p className="text-[11px] text-gray-500">{formatDate(entry.occurred_at)}</p>
                      </div>
                      {entry.note && <p className="mt-2 text-sm text-gray-300">{entry.note}</p>}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="border-white/10 bg-surface">
              <CardHeader>
                <CardTitle className="text-white">Workflow Notes</CardTitle>
                <CardDescription className="text-gray-400">
                  CAO and compliance can use this panel as the single place to clear YouTube rights issues.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-gray-300">
                <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                  <p className="font-medium text-white">Whitelist requests</p>
                  <p className="mt-1 text-gray-400">
                    Add the channel URL once, route it to the manual Admin Hub or partner workflow, then mark it Whitelisted when the case is approved.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                  <p className="font-medium text-white">Disputes</p>
                  <p className="mt-1 text-gray-400">
                    Use the claimed video URL, claim ID, and release evidence dropdown to generate the release packet before resolving the claim.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                  <p className="font-medium text-white">Notifications</p>
                  <p className="mt-1 text-gray-400">
                    Resolved disputes send a silver-branded confirmation email to the label or release owner automatically.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </Layout>
  );
}
