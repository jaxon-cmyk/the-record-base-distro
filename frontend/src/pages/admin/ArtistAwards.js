import { useEffect, useMemo, useState } from 'react';
import { Award, Bell, ExternalLink, Eye, EyeOff, Mail, RefreshCw, Save, Send, Sparkles, Star, Trophy, Users } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { buildPublicSiteUrl } from '../../lib/backendUrl';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';

const awardDisclaimer = 'TRB Awards are independent certifications issued by The Record Base. TRB Awards are not affiliated with RIAA, Spotify, Apple Music, YouTube, Billboard, or any other third-party platform.';

const statusStyles = {
  sent: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  eligible: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  draft: 'border-white/10 bg-white/[0.04] text-white/70',
  accepted: 'border-violet-400/30 bg-violet-400/10 text-violet-200',
  posted: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  archived: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-300',
};

const honorRank = {
  custom_award: 10,
  diamond_certified: 20,
  platinum_certified: 30,
  gold_certified: 40,
  artist_of_the_month: 50,
  rising_artist: 60,
  independent_artist: 70,
  certified_album: 80,
  certified_single: 90,
  silver_certified: 100,
  bronze_certified: 110,
  first_release_award: 120,
};

const emptyForm = {
  award_key: 'bronze_certified',
  user_id: '',
  release_id: '',
  award_label: '',
  artist_name: '',
  recipient_email: '',
  release_title: '',
  spotify_streams: '',
  notes: '',
  custom_award_asset_filename: '',
};

function awardEmailAlreadySent(award) {
  const status = (award?.status || '').toLowerCase();
  const emailStatus = (award?.email_status || '').toLowerCase();
  return Boolean(award?.email_sent_at || emailStatus === 'sent' || ['sent', 'accepted', 'posted'].includes(status));
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function requirementLine(item) {
  if (item.key === 'custom_award') return 'One-time award with an uploaded custom plaque image';
  if (!item.automatic) return 'Manual editorial award';
  if (item.trigger === 'first_release_sent_to_distribution') return 'First approved release sent to distribution through TRB';
  const target = item.release_kind === 'album' ? 'album/project' : item.release_kind === 'single' ? 'single' : 'release';
  return `${formatNumber(item.minimum_spotify_streams)} Spotify streams on a ${target}`;
}

function formatAccountPriorityLevel(level) {
  const normalized = (level || '').toLowerCase();
  if (normalized === 'vip') return 'Priority VIP';
  if (normalized === 'priority') return 'Priority Account';
  return level || 'Default';
}

function getAwardHonorRank(award) {
  const key = (award?.award_key || '').toLowerCase();
  if (honorRank[key]) return honorRank[key];
  const label = (award?.award_label || '').toLowerCase();
  if (label.includes('diamond')) return honorRank.diamond_certified;
  if (label.includes('platinum')) return honorRank.platinum_certified;
  if (label.includes('gold')) return honorRank.gold_certified;
  if (label.includes('artist of the month')) return honorRank.artist_of_the_month;
  if (label.includes('rising')) return honorRank.rising_artist;
  if (label.includes('independent')) return honorRank.independent_artist;
  if (label.includes('certified album')) return honorRank.certified_album;
  if (label.includes('certified single')) return honorRank.certified_single;
  if (label.includes('silver')) return honorRank.silver_certified;
  if (label.includes('bronze')) return honorRank.bronze_certified;
  if (label.includes('first release')) return honorRank.first_release_award;
  return 75;
}

function getAwardDate(award) {
  return new Date(award.email_sent_at || award.created_at || 0).getTime() || 0;
}

function isPublicWallEligible(award) {
  const status = (award.status || '').toLowerCase();
  return !['draft', 'archived'].includes(status) && award.public_visible !== false;
}

export default function AdminArtistAwards() {
  const [data, setData] = useState({ requirements: [], items: [], artists: [], releases: [], email_configured: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const [scanningFirstRelease, setScanningFirstRelease] = useState(false);
  const [visibilitySavingId, setVisibilitySavingId] = useState(null);
  const [featureSavingId, setFeatureSavingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [customAwardFile, setCustomAwardFile] = useState(null);
  const [customAwardUploadName, setCustomAwardUploadName] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [editDraft, setEditDraft] = useState({});
  const awardWallUrl = buildPublicSiteUrl('/awards/wall');

  const selectedAward = useMemo(
    () => data.items.find((item) => item.id === selectedId) || data.items[0] || null,
    [data.items, selectedId]
  );

  const loadAwards = async () => {
    setLoading(true);
    setError('');
    try {
      const { data: payload } = await adminAPI.getArtistAwards();
      setData(payload);
      if (!selectedId && payload.items?.length) {
        setSelectedId(payload.items[0].id);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load artist awards.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAwards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedAward) {
      setEditDraft({});
      return;
    }
    setEditDraft({
      artist_name: selectedAward.artist_name || '',
      recipient_email: selectedAward.recipient_email || '',
      release_title: selectedAward.release_title || '',
      award_label: selectedAward.award_label || '',
      spotify_streams: selectedAward.spotify_streams || 0,
      status: selectedAward.status || 'eligible',
      email_subject: selectedAward.email_subject || '',
      email_body: selectedAward.email_body || '',
      notes: selectedAward.notes || '',
    });
  }, [selectedAward]);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (field === 'release_id') {
      const release = data.releases.find((item) => item.id === value);
      if (release) {
        setForm((current) => ({
          ...current,
          release_id: value,
          user_id: release.user_id || current.user_id,
          release_title: release.title || current.release_title,
          artist_name: release.artist_name || current.artist_name,
          spotify_streams: release.streams || current.spotify_streams,
        }));
      }
    }
    if (field === 'user_id') {
      const artist = data.artists.find((item) => item.id === value);
      if (artist) {
        setForm((current) => ({
          ...current,
          user_id: value,
          artist_name: artist.name || current.artist_name,
          recipient_email: artist.email || current.recipient_email,
        }));
      }
    }
  };

  const createAward = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      let customAwardAssetFilename = form.custom_award_asset_filename || '';
      if (form.award_key === 'custom_award') {
        if (!form.award_label.trim()) {
          setError('Custom awards need an award name.');
          return;
        }
        if (customAwardFile) {
          const { data: uploaded } = await adminAPI.uploadArtistAwardAsset(customAwardFile);
          customAwardAssetFilename = uploaded.filename;
        }
        if (!customAwardAssetFilename) {
          setError('Custom awards need an uploaded award image.');
          return;
        }
      }
      const payload = {
        ...form,
        user_id: form.user_id || undefined,
        release_id: form.release_id || undefined,
        spotify_streams: form.spotify_streams === '' ? undefined : Number(form.spotify_streams),
        custom_award_asset_filename: customAwardAssetFilename || undefined,
      };
      const { data: created } = await adminAPI.createArtistAward(payload);
      setMessage('Award created.');
      setSelectedId(created.id);
      setForm(emptyForm);
      setCustomAwardFile(null);
      setCustomAwardUploadName('');
      await loadAwards();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create award.');
    } finally {
      setSaving(false);
    }
  };

  const saveAward = async () => {
    if (!selectedAward) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...editDraft,
        spotify_streams: Number(editDraft.spotify_streams || 0),
      };
      if (selectedAward.award_key !== 'custom_award') {
        delete payload.award_label;
      }
      const { data: updated } = await adminAPI.updateArtistAward(selectedAward.id, payload);
      setMessage('Award updated.');
      setSelectedId(updated.id);
      await loadAwards();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update award.');
    } finally {
      setSaving(false);
    }
  };

  const sendAward = async () => {
    if (!selectedAward) return;
    if (awardEmailAlreadySent(selectedAward)) {
      setError('This award email has already been sent and cannot be resent.');
      return;
    }
    setSendingId(selectedAward.id);
    setError('');
    setMessage('');
    try {
      await adminAPI.sendArtistAward(selectedAward.id);
      setMessage('Award email sent.');
      await loadAwards();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not send award email.');
    } finally {
      setSendingId(null);
    }
  };

  const toggleSelectedAwardVisibility = async () => {
    if (!selectedAward) return;
    setVisibilitySavingId(selectedAward.id);
    setError('');
    setMessage('');
    try {
      const nextPublic = selectedAward.public_visible === false;
      const { data: updated } = await adminAPI.updateArtistAward(selectedAward.id, { public_visible: nextPublic });
      setMessage(nextPublic ? 'Award is now public.' : 'Award is now private.');
      setData((current) => ({
        ...current,
        items: (current.items || []).map((item) => item.id === selectedAward.id ? { ...item, ...updated } : item),
      }));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update award visibility.');
    } finally {
      setVisibilitySavingId(null);
    }
  };

  const toggleSelectedAwardFeature = async () => {
    if (!selectedAward) return;
    setFeatureSavingId(selectedAward.id);
    setError('');
    setMessage('');
    try {
      const nextFeatured = selectedAward.front_page_featured !== true;
      const { data: updated } = await adminAPI.updateArtistAward(selectedAward.id, { front_page_featured: nextFeatured });
      setMessage(nextFeatured ? 'Award will be featured on the front page.' : 'Award removed from front page features.');
      setData((current) => ({
        ...current,
        items: (current.items || []).map((item) => item.id === selectedAward.id ? { ...item, ...updated } : item),
      }));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update front page feature.');
    } finally {
      setFeatureSavingId(null);
    }
  };

  const scanFirstReleaseAwards = async () => {
    setScanningFirstRelease(true);
    setError('');
    setMessage('');
    try {
      const { data: result } = await adminAPI.scanFirstReleaseAwards();
      setMessage(`First release scan complete. Sent ${result.sent_count || 0} email${result.sent_count === 1 ? '' : 's'}.`);
      await loadAwards();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not scan first release awards.');
    } finally {
      setScanningFirstRelease(false);
    }
  };

  const stats = useMemo(() => {
    const sent = data.items.filter((item) => item.status === 'sent').length;
    const automatic = data.items.filter((item) => item.source !== 'manual_admin').length;
    const priority = data.items.filter((item) => item.priority_upgraded_to).length;
    const publicCount = data.items.filter((item) => item.public_visible !== false).length;
    const privateCount = data.items.filter((item) => item.public_visible === false).length;
    const featuredCount = data.items.filter((item) => item.front_page_featured === true).length;
    return { sent, automatic, priority, publicCount, privateCount, featuredCount };
  }, [data.items]);

  const weeklyPublicAwards = useMemo(() => {
    const now = new Date();
    const weekStart = new Date(now);
    const day = weekStart.getDay();
    weekStart.setDate(weekStart.getDate() - ((day + 6) % 7));
    weekStart.setHours(0, 0, 0, 0);
    return [...data.items]
      .filter((award) => isPublicWallEligible(award) && (award.front_page_featured === true || getAwardDate(award) >= weekStart.getTime()))
      .sort((a, b) => {
        const featuredSort = (a.front_page_featured === true ? 0 : 1) - (b.front_page_featured === true ? 0 : 1);
        return featuredSort || getAwardHonorRank(a) - getAwardHonorRank(b) || getAwardDate(b) - getAwardDate(a);
      })
      .slice(0, 10);
  }, [data.items]);

  const labelLeaderboard = useMemo(() => {
    const buckets = new Map();
    data.items.forEach((award) => {
      const key = String(award.user_id || award.recipient_email || award.artist_name || 'unknown').toLowerCase();
      const current = buckets.get(key) || {
        artist_name: award.artist_name || award.recipient_email || 'Artist',
        award_count: 0,
        sent_count: 0,
        highest_award_label: '',
        highest_rank: 999,
      };
      const rank = getAwardHonorRank(award);
      current.award_count += 1;
      if ((award.email_status || '').toLowerCase() === 'sent' || (award.status || '').toLowerCase() === 'sent') {
        current.sent_count += 1;
      }
      if (rank < current.highest_rank) {
        current.highest_rank = rank;
        current.highest_award_label = award.award_label;
      }
      buckets.set(key, current);
    });
    return [...buckets.values()]
      .sort((a, b) => a.highest_rank - b.highest_rank || b.award_count - a.award_count || a.artist_name.localeCompare(b.artist_name))
      .slice(0, 10);
  }, [data.items]);

  return (
    <Layout>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">TRB Awards</Badge>
            <Badge className={data.email_configured ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'}>
              {data.email_configured ? 'Email ready' : 'Email not configured'}
            </Badge>
          </div>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">Artist Awards</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-white/60">
            Manage TRB award requirements, manual editorial awards, and the stream-triggered Spotify certification emails.
          </p>
          <p className="mt-2 max-w-3xl text-xs leading-6 text-white/45">
            {awardDisclaimer}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <a href={awardWallUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              View Public Wall
            </a>
          </Button>
          <Button onClick={scanFirstReleaseAwards} disabled={scanningFirstRelease} className="bg-white text-black hover:bg-white/90">
            <Sparkles className="mr-2 h-4 w-4" />
            {scanningFirstRelease ? 'Scanning...' : 'Scan First Release Awards'}
          </Button>
          <Button onClick={loadAwards} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {(message || error) && (
        <div className={`mt-5 rounded-lg border px-4 py-3 text-sm ${error ? 'border-red-400/30 bg-red-500/10 text-red-200' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'}`}>
          {error || message}
        </div>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {[
          ['Awards', data.items.length, Award],
          ['Automatic', stats.automatic, Sparkles],
          ['Sent', stats.sent, Mail],
        ].map(([label, value, Icon]) => (
          <Card key={label} className="border-white/10 bg-white/[0.03]">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-sm text-white/50">{label}</p>
                <p className="mt-1 text-2xl font-semibold text-white">{value}</p>
              </div>
              <Icon className="h-5 w-5 text-white/50" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card className="border-white/10 bg-white/[0.03]">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-white">
                <Trophy className="h-5 w-5 text-amber-200" />
                Award Wall Tools
              </CardTitle>
              <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">{weeklyPublicAwards.length}/10 featured this week</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
            <div className="grid gap-3">
              <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-white/55">Public awards</p>
                  <Eye className="h-4 w-4 text-white/45" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-white">{stats.publicCount}</p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-white/55">Private awards</p>
                  <EyeOff className="h-4 w-4 text-white/45" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-white">{stats.privateCount}</p>
              </div>
              <div className="rounded-lg border border-amber-400/25 bg-amber-400/10 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-amber-100/80">Front page featured</p>
                  <Star className="h-4 w-4 text-amber-200" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-white">{stats.featuredCount}</p>
              </div>
              <div className="rounded-lg border border-[#66a8ff]/20 bg-[#0070f3]/10 p-4">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#9cc7ff]" />
                  <p className="font-medium text-white">Notification process</p>
                </div>
                <p className="mt-2 text-sm leading-6 text-white/60">
                  Artists are notified when a stream-based award is at least 80% unlocked. First Release Awards are still handled by the scan button above.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/20">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                <p className="font-medium text-white">Weekly public wall preview</p>
                <Button asChild size="sm" variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
                  <a href={awardWallUrl} target="_blank" rel="noreferrer">Open</a>
                </Button>
              </div>
              <div className="max-h-72 overflow-auto">
                {weeklyPublicAwards.length === 0 ? (
                  <p className="p-4 text-sm text-white/50">No public award wall entries yet this week.</p>
                ) : (
                  weeklyPublicAwards.map((award, index) => (
                    <div key={award.id} className="grid gap-3 border-b border-white/10 p-4 last:border-b-0 sm:grid-cols-[42px_1fr_auto] sm:items-center">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm font-semibold text-white">{index + 1}</div>
                      <div>
                        <p className="font-medium text-white">{award.award_label}</p>
                        <p className="mt-1 text-sm text-white/50">{award.artist_name || 'Artist'} - {award.release_title || 'No release'}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 sm:justify-end">
                        {award.front_page_featured === true && <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">Front Page</Badge>}
                        <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">Public</Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-white/10 bg-white/[0.03]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Users className="h-5 w-5 text-[#9cc7ff]" />
              Label Leaderboard
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-[420px] overflow-auto">
            {labelLeaderboard.length === 0 ? (
              <p className="text-sm text-white/50">No awarded artists yet.</p>
            ) : (
              labelLeaderboard.map((artist, index) => (
                <div key={`${artist.artist_name}-${index}`} className="grid gap-3 border-b border-white/10 py-3 last:border-b-0 sm:grid-cols-[40px_1fr_auto] sm:items-center">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/30 text-sm font-semibold text-white">{index + 1}</div>
                  <div>
                    <p className="font-medium text-white">{artist.artist_name}</p>
                    <p className="mt-1 text-xs text-white/45">Highest honor: {artist.highest_award_label || 'Awarded artist'}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Badge className="border-white/10 bg-white/[0.04] text-white/70">{artist.award_count} awards</Badge>
                    <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">{artist.sent_count} sent</Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-6">
          <Card className="border-white/10 bg-white/[0.03]">
            <CardHeader>
              <CardTitle className="text-white">Requirements</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {data.requirements.map((item) => (
                <div key={item.key} className="rounded-lg border border-white/10 bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-white">{item.label}</p>
                    <Badge className={item.automatic ? 'border-sky-400/30 bg-sky-400/10 text-sky-200' : 'border-violet-400/30 bg-violet-400/10 text-violet-200'}>
                      {item.automatic ? 'Auto' : 'Manual'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-white/55">{requirementLine(item)}</p>
                  {item.account_priority_level && (
                    <p className="mt-2 text-xs uppercase tracking-[0.18em] text-amber-200">
                      Upgrades account to {formatAccountPriorityLevel(item.account_priority_level)}
                    </p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="border-white/10 bg-white/[0.03]">
            <CardHeader>
              <CardTitle className="text-white">Create Award</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={createAward} className="grid gap-4">
                <div>
                  <Label className="text-white/70">Award</Label>
                  <select value={form.award_key} onChange={(event) => updateForm('award_key', event.target.value)} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black px-3 text-sm text-white">
                    {data.requirements.map((item) => (
                      <option key={item.key} value={item.key}>{item.label}</option>
                    ))}
                  </select>
                </div>
                {form.award_key === 'custom_award' && (
                  <div className="rounded-lg border border-amber-400/20 bg-amber-400/10 p-4">
                    <Label className="text-white/70">Custom Award Name</Label>
                    <Input value={form.award_label} onChange={(event) => updateForm('award_label', event.target.value)} placeholder="Example: Breakout Artist Award" className="mt-2 border-white/10 bg-black text-white" />
                    <Label className="mt-4 block text-white/70">Award Image</Label>
                    <Input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(event) => {
                        const file = event.target.files?.[0] || null;
                        setCustomAwardFile(file);
                        setCustomAwardUploadName(file?.name || '');
                        updateForm('custom_award_asset_filename', '');
                      }}
                      className="mt-2 border-white/10 bg-black text-white file:mr-3 file:rounded-md file:border-0 file:bg-white file:px-3 file:py-1 file:text-sm file:font-medium file:text-black"
                    />
                    <p className="mt-2 text-xs text-white/50">
                      {customAwardUploadName || 'Upload the finished plaque or award image for this one recipient.'}
                    </p>
                  </div>
                )}
                <div>
                  <Label className="text-white/70">Release</Label>
                  <select value={form.release_id} onChange={(event) => updateForm('release_id', event.target.value)} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black px-3 text-sm text-white">
                    <option value="">No release</option>
                    {data.releases.map((release) => (
                      <option key={release.id} value={release.id}>{release.title} - {release.artist_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-white/70">Artist Account</Label>
                  <select value={form.user_id} onChange={(event) => updateForm('user_id', event.target.value)} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black px-3 text-sm text-white">
                    <option value="">No account</option>
                    {data.artists.map((artist) => (
                      <option key={artist.id} value={artist.id}>{artist.name} - {artist.email}</option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-white/70">Artist Name</Label>
                    <Input value={form.artist_name} onChange={(event) => updateForm('artist_name', event.target.value)} className="mt-2 border-white/10 bg-black text-white" />
                  </div>
                  <div>
                    <Label className="text-white/70">Recipient Email</Label>
                    <Input value={form.recipient_email} onChange={(event) => updateForm('recipient_email', event.target.value)} className="mt-2 border-white/10 bg-black text-white" />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-white/70">Release Title</Label>
                    <Input value={form.release_title} onChange={(event) => updateForm('release_title', event.target.value)} className="mt-2 border-white/10 bg-black text-white" />
                  </div>
                  <div>
                    <Label className="text-white/70">Spotify Streams</Label>
                    <Input type="number" min="0" value={form.spotify_streams} onChange={(event) => updateForm('spotify_streams', event.target.value)} className="mt-2 border-white/10 bg-black text-white" />
                  </div>
                </div>
                <Button type="submit" disabled={saving} className="bg-white text-black hover:bg-white/90">
                  <Save className="mr-2 h-4 w-4" />
                  Create
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
          <Card className="border-white/10 bg-white/[0.03]">
            <CardHeader>
              <CardTitle className="text-white">Award Queue</CardTitle>
            </CardHeader>
            <CardContent className="max-h-[760px] space-y-3 overflow-auto">
              {loading && <p className="text-sm text-white/50">Loading awards...</p>}
              {!loading && data.items.length === 0 && <p className="text-sm text-white/50">No awards yet.</p>}
              {data.items.map((award) => (
                <button key={award.id} type="button" onClick={() => setSelectedId(award.id)} className={`w-full rounded-lg border p-4 text-left transition ${selectedAward?.id === award.id ? 'border-white/30 bg-white/[0.07]' : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'}`}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-white">{award.award_label}</p>
                    <Badge className={statusStyles[award.status] || statusStyles.draft}>{award.status || 'draft'}</Badge>
                  </div>
                  <p className="mt-2 truncate text-sm text-white/65">{award.artist_name || 'Artist'} - {award.release_title || 'No release'}</p>
                  <p className="mt-1 text-xs text-white/40">{formatNumber(award.spotify_streams)} Spotify streams</p>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="border-white/10 bg-white/[0.03]">
            <CardHeader>
              <CardTitle className="text-white">Edit & Send</CardTitle>
            </CardHeader>
            <CardContent>
              {!selectedAward ? (
                <p className="text-sm text-white/50">Select an award to edit it.</p>
              ) : (
                <div className="grid gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-4">
                    <div>
                      <p className="text-lg font-semibold text-white">{selectedAward.award_label}</p>
                      <p className="text-sm text-white/50">
                        {selectedAward.award_key === 'custom_award' ? 'Custom one-time award' : selectedAward.source === 'spotify_import' ? 'Automatic Spotify award' : 'Manual award'}
                      </p>
                    </div>
	                    {selectedAward.priority_upgraded_to && (
	                      <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">
	                        {formatAccountPriorityLevel(selectedAward.priority_upgraded_to)}
	                      </Badge>
	                    )}
	                    <Badge className={selectedAward.public_visible === false ? 'border-zinc-500/30 bg-zinc-500/10 text-zinc-300' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'}>
	                      {selectedAward.public_visible === false ? 'Private' : 'Public'}
	                    </Badge>
	                    {selectedAward.front_page_featured === true && (
	                      <Badge className="border-amber-400/30 bg-amber-400/10 text-amber-200">
	                        Front Page
	                      </Badge>
	                    )}
	                  </div>

                  {selectedAward.award_key === 'custom_award' && (
                    <div>
                      <Label className="text-white/70">Custom Award Name</Label>
                      <Input value={editDraft.award_label || ''} onChange={(event) => setEditDraft((current) => ({ ...current, award_label: event.target.value }))} className="mt-2 border-white/10 bg-black text-white" />
                      {selectedAward.award_image_url && (
                        <div className="mt-3 overflow-hidden rounded-lg border border-white/10 bg-black/30">
                          <img src={selectedAward.award_image_url} alt={selectedAward.award_label} className="max-h-64 w-full object-contain" />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label className="text-white/70">Artist Name</Label>
                      <Input value={editDraft.artist_name || ''} onChange={(event) => setEditDraft((current) => ({ ...current, artist_name: event.target.value }))} className="mt-2 border-white/10 bg-black text-white" />
                    </div>
                    <div>
                      <Label className="text-white/70">Recipient Email</Label>
                      <Input value={editDraft.recipient_email || ''} onChange={(event) => setEditDraft((current) => ({ ...current, recipient_email: event.target.value }))} className="mt-2 border-white/10 bg-black text-white" />
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label className="text-white/70">Release Title</Label>
                      <Input value={editDraft.release_title || ''} onChange={(event) => setEditDraft((current) => ({ ...current, release_title: event.target.value }))} className="mt-2 border-white/10 bg-black text-white" />
                    </div>
                    <div>
                      <Label className="text-white/70">Status</Label>
                      <select value={editDraft.status || 'eligible'} onChange={(event) => setEditDraft((current) => ({ ...current, status: event.target.value }))} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black px-3 text-sm text-white">
                        {['eligible', 'draft', 'sent', 'accepted', 'posted', 'archived'].map((status) => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <Label className="text-white/70">Email Subject</Label>
                    <Input value={editDraft.email_subject || ''} onChange={(event) => setEditDraft((current) => ({ ...current, email_subject: event.target.value }))} placeholder={`You earned a TRB ${selectedAward.award_label}`} className="mt-2 border-white/10 bg-black text-white" />
                  </div>
                  <div>
                    <Label className="text-white/70">Email Body</Label>
                    <Textarea value={editDraft.email_body || ''} onChange={(event) => setEditDraft((current) => ({ ...current, email_body: event.target.value }))} placeholder="Leave blank to use the default TRB award email." className="mt-2 min-h-32 border-white/10 bg-black text-white" />
                  </div>
                  <div>
                    <Label className="text-white/70">Notes</Label>
                    <Textarea value={editDraft.notes || ''} onChange={(event) => setEditDraft((current) => ({ ...current, notes: event.target.value }))} className="mt-2 min-h-20 border-white/10 bg-black text-white" />
                  </div>
		                  <div className="flex flex-wrap gap-3">
		                    <Button onClick={toggleSelectedAwardFeature} disabled={featureSavingId === selectedAward.id} className={selectedAward.front_page_featured === true ? 'bg-amber-400 text-black hover:bg-amber-300' : 'bg-white text-black hover:bg-white/90'}>
		                      <Star className="mr-2 h-4 w-4" />
		                      {featureSavingId === selectedAward.id ? 'Saving...' : selectedAward.front_page_featured === true ? 'Remove Front Page Feature' : 'Feature on Front Page'}
		                    </Button>
		                    <Button onClick={toggleSelectedAwardVisibility} disabled={visibilitySavingId === selectedAward.id} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
	                      {selectedAward.public_visible === false ? <Eye className="mr-2 h-4 w-4" /> : <EyeOff className="mr-2 h-4 w-4" />}
	                      {visibilitySavingId === selectedAward.id ? 'Saving...' : selectedAward.public_visible === false ? 'Make Public' : 'Make Private'}
	                    </Button>
	                    <Button onClick={saveAward} disabled={saving} variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.06]">
	                      <Save className="mr-2 h-4 w-4" />
	                      Save
                    </Button>
                    <Button onClick={sendAward} disabled={sendingId === selectedAward.id || awardEmailAlreadySent(selectedAward)} className="bg-white text-black hover:bg-white/90">
                      <Send className="mr-2 h-4 w-4" />
                      {awardEmailAlreadySent(selectedAward) ? 'Already Sent' : 'Send Award'}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
