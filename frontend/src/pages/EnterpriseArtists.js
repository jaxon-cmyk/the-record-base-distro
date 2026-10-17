import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { EnterpriseShell } from '../components/EnterpriseShell';
import { enterpriseArtistsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Switch } from '../components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../components/ui/select';
import {
  Loader2, Lock, Plus, Trash2, Users, Link2, Music, Search, UploadCloud, PencilLine, RotateCcw, AlertTriangle, CalendarClock, CheckCircle2, Download,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { getEffectivePlan, getPlanArtistLimit, hasArtistRosterAccess } from '../lib/entitlements';

const initialForm = {
  name: '',
  spotify_uri: '',
  apple_id: '',
  instagram: '',
  tiktok: '',
  youtube: '',
  website: '',
  notes: '',
  status: 'needs_links',
  tags: '',
  is_new_artist: false,
  hometown: '',
  headline: '',
  press_kit_url: '',
  mailing_list_intro: '',
};

const rosterStatusOptions = [
  { value: 'needs_links', label: 'Needs Links', tone: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'ready', label: 'Ready', tone: 'bg-[#0070f3]/15 text-blue-200 border-[#0070f3]/30' },
  { value: 'active', label: 'Active', tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
];

const rosterTemplateHeaders = [
  'name',
  'spotify_uri',
  'apple_id',
  'instagram',
  'tiktok',
  'youtube',
  'website',
  'hometown',
  'headline',
  'press_kit_url',
  'mailing_list_intro',
  'status',
  'tags',
  'is_new_artist',
  'notes',
];

const parseTags = (value) => value
  .split(',')
  .map((tag) => tag.trim())
  .filter(Boolean);

function csvEscape(value = '') {
  const stringValue = `${value ?? ''}`;
  if (!/[",\n]/.test(stringValue)) return stringValue;
  return `"${stringValue.replace(/"/g, '""')}"`;
}

function downloadRosterTemplate() {
  const sampleRows = [
    rosterTemplateHeaders,
    [
      'Jaxon West',
      'spotify:artist:123example',
      '1616161616',
      '@jaxonwest',
      '@jaxonwestmusic',
      'https://youtube.com/@jaxonwest',
      'https://jaxonwest.com',
      'Denver, CO',
      'Late-night rap records with big hooks.',
      'https://jaxonwest.com/press',
      'Get first access to new drops, behind-the-scenes notes, and ticket alerts.',
      'active',
      'priority, summer rollout',
      'false',
      'Main roster artist with existing DSP links.',
    ],
    [
      'Night Bloom',
      '',
      '',
      '@nightbloom',
      '@nightbloommusic',
      '',
      '',
      'Phoenix, AZ',
      'Dream-pop duo building toward a debut EP.',
      '',
      'Subscribers get unreleased demos and release-day reminders.',
      'needs_links',
      'new artist, onboarding',
      'true',
      'Brand new act. Keep naming consistent across first release.',
    ],
  ]
    .map((row) => row.map(csvEscape).join(','))
    .join('\n');

  const blob = new Blob([sampleRows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'trb-artist-roster-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function EnterpriseArtists() {
  const { user } = useAuth();
  const [artists, setArtists] = useState([]);
  const [artistSlotUsage, setArtistSlotUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [form, setForm] = useState(initialForm);
  const fileInputRef = useRef(null);

  const canAccessRoster = hasArtistRosterAccess(user);
  const artistLimit = artistSlotUsage?.limit ?? getPlanArtistLimit(user);
  const hasArtistLimit = Number.isInteger(artistLimit);
  const artistSlotsUsed = artistSlotUsage?.used ?? artists.length;
  const artistSlotsRemaining = hasArtistLimit ? Math.max(artistLimit - artistSlotsUsed, 0) : null;
  const artistLimitReached = hasArtistLimit && artistSlotsRemaining <= 0;
  const canCreateArtistProfile = editingId || !artistLimitReached;
  const isTrueEnterprisePortal = getEffectivePlan(user) === 'enterprise' || Boolean(user?.enterprise_portal_enabled || user?.enterprise_access_enabled || user?.enterprise_partner);
  const Shell = isTrueEnterprisePortal ? EnterpriseShell : Layout;
  const shellProps = isTrueEnterprisePortal ? {
    title: 'Enterprise Artist Library',
    subtitle: 'Manage roster profiles, DSP links, and release-ready artist details from inside the private portal.',
    status: 'Enterprise Portal Online',
    labelName: user?.label_name || user?.artist_name || 'Enterprise Portal',
    profileName: user?.label_name || user?.artist_name || 'Enterprise Portal',
    actions: (
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
          <Link to="/enterprise/upload">
            Upload
          </Link>
        </Button>
        <Button asChild variant="outline" className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]">
          <Link to="/enterprise/dashboard">
            Dashboard
          </Link>
        </Button>
      </div>
    ),
  } : {};

  useEffect(() => {
    if (canAccessRoster) {
      loadArtists();
    }
  }, [canAccessRoster]);

  const filteredArtists = useMemo(() => artists.filter((artist) => {
    const haystack = [
      artist.name,
      artist.notes,
      ...(artist.tags || []),
    ].filter(Boolean).join(' ').toLowerCase();
    const matchesQuery = !query.trim() || haystack.includes(query.trim().toLowerCase());
    const matchesStatus = statusFilter === 'all' || artist.status === statusFilter;
    return matchesQuery && matchesStatus;
  }), [artists, query, statusFilter]);

  const rosterSummary = useMemo(() => ({
    total: artists.length,
    ready: artists.filter((artist) => artist.readiness?.is_ready).length,
    needsAttention: artists.filter((artist) => (artist.readiness?.missing_items || []).length > 0).length,
    linkedReleases: artists.reduce((sum, artist) => sum + (artist.linked_release_count || 0), 0),
  }), [artists]);

  const loadArtists = async () => {
    setLoading(true);
    const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
    try {
      const [{ data }, { data: slotUsage }] = await Promise.all([
        enterpriseArtistsAPI.getAll(),
        enterpriseArtistsAPI.getSlotUsage(),
      ]);
      setArtists(data);
      setArtistSlotUsage(slotUsage);
      setError('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load artist roster.');
    } finally {
      window.clearTimeout(loadingTimer);
      setLoading(false);
    }
  };

  const refreshArtistSlotUsage = async () => {
    const { data } = await enterpriseArtistsAPI.getSlotUsage();
    setArtistSlotUsage(data);
  };

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const resetForm = () => {
    setEditingId('');
    setForm(initialForm);
  };

  const handleCreateOrUpdate = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.name.trim()) {
      setError('Artist name is required.');
      return;
    }
    if (!editingId && artistLimitReached) {
      setError(`Your plan includes ${artistLimit} artist slot${artistLimit === 1 ? '' : 's'}. Primary artists use these slots; featured artists do not.`);
      return;
    }

    const payload = {
      ...form,
      tags: parseTags(form.tags),
    };

    setSaving(true);
    try {
      if (editingId) {
        const { data } = await enterpriseArtistsAPI.update(editingId, payload);
        setArtists((current) => current.map((artist) => (artist.id === editingId ? data : artist)));
        setSuccess('Artist profile updated.');
      } else {
        const { data } = await enterpriseArtistsAPI.create(payload);
        setArtists((current) => [data, ...current]);
        setSuccess('Artist profile saved.');
      }
      await refreshArtistSlotUsage();
      resetForm();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save artist profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (artist) => {
    setEditingId(artist.id);
    setForm({
      name: artist.name || '',
      spotify_uri: artist.spotify_uri || '',
      apple_id: artist.apple_id || '',
      instagram: artist.instagram || '',
      tiktok: artist.tiktok || '',
      youtube: artist.youtube || '',
      website: artist.website || '',
      notes: artist.notes || '',
      status: artist.status || 'needs_links',
      tags: (artist.tags || []).join(', '),
      is_new_artist: !!artist.is_new_artist,
      hometown: artist.hometown || '',
      headline: artist.headline || '',
      press_kit_url: artist.press_kit_url || '',
      mailing_list_intro: artist.mailing_list_intro || '',
    });
    setSuccess('');
    setError('');
  };

  const handleDelete = async (artistId) => {
    setDeletingId(artistId);
    setError('');
    setSuccess('');
    try {
      await enterpriseArtistsAPI.delete(artistId);
      setArtists((current) => current.filter((artist) => artist.id !== artistId));
      await refreshArtistSlotUsage();
      if (editingId === artistId) {
        resetForm();
      }
      setSuccess('Artist profile removed.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete artist profile.');
    } finally {
      setDeletingId('');
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await enterpriseArtistsAPI.importCsv(file);
      setArtists(data.artists || []);
      await refreshArtistSlotUsage();
      setSuccess(`CSV imported. ${data.created} created, ${data.updated} updated, ${data.skipped} skipped.`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to import roster CSV.');
    } finally {
      setImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <Shell {...shellProps}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!canAccessRoster ? (
          <div className="max-w-lg mx-auto text-center py-20">
            <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-6">
              <Lock className="w-10 h-10 text-red-300" />
            </div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white mb-3">
              Enterprise Access Required
            </h1>
            <p className="text-gray-400">
              Your current role does not include access to the enterprise artist library. Ask your owner or admin if you need this roster enabled.
            </p>
          </div>
        ) : (
          <>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">
              Enterprise Artist Library
            </h1>
            <p className="text-gray-400 mt-1 max-w-2xl">
              Build a release-ready roster with links, statuses, notes, and tags so your team can move faster when it is time to upload.
            </p>
          </div>
          <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10 px-4 py-3 space-y-3">
            <p className="text-sm text-blue-100">
              {hasArtistLimit
                ? `Your plan includes ${artistLimit} artist slot${artistLimit === 1 ? '' : 's'} shared by saved artists and primary artists on releases, with ${artistSlotsRemaining} open slot${artistSlotsRemaining === 1 ? '' : 's'} remaining.`
                : 'Saved artist profiles flow into the enterprise upload library and are available across the private portal.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleImport} />
              <Button
                type="button"
                variant="outline"
                onClick={downloadRosterTemplate}
                className="border-[#0070f3]/40 text-white hover:bg-[#0070f3]/10"
              >
                <Download className="w-4 h-4 mr-2" />
                Download Enterprise Template
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="border-[#0070f3]/40 text-white hover:bg-[#0070f3]/10"
              >
                {importing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
                Import Roster CSV
              </Button>
              <p className="text-xs text-gray-400 self-center">
                One row per artist. Includes links, socials, public profile fields, status, tags, and notes.
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded bg-red-500/10 border border-red-500/40 text-red-300 text-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-6 p-3 rounded bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-sm">
            {success}
          </div>
        )}

        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Roster Size', value: rosterSummary.total, icon: Users, tone: 'bg-[#0070f3]/15 text-[#66a8ff]' },
            { label: 'Ready Profiles', value: rosterSummary.ready, icon: CheckCircle2, tone: 'bg-emerald-500/15 text-emerald-300' },
            { label: 'Needs Attention', value: rosterSummary.needsAttention, icon: AlertTriangle, tone: 'bg-amber-500/15 text-amber-200' },
            { label: 'Linked Releases', value: rosterSummary.linkedReleases, icon: CalendarClock, tone: 'bg-white/10 text-white' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="rounded-lg border border-white/10 bg-surface p-5">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-4 ${item.tone}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <p className="text-sm text-gray-500 mb-1">{item.label}</p>
                <p className="font-unbounded text-2xl text-white">{item.value}</p>
              </div>
            );
          })}
        </div>

        <div className="grid xl:grid-cols-[430px_minmax(0,1fr)] gap-8">
          <motion.form
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            onSubmit={handleCreateOrUpdate}
            className="rounded-lg border border-white/10 bg-surface p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  {editingId ? <PencilLine className="w-5 h-5 text-[#0070f3]" /> : <Plus className="w-5 h-5 text-[#0070f3]" />}
                </div>
                <div>
                  <h2 className="text-white font-semibold">{editingId ? 'Edit Artist Profile' : 'Add Artist Profile'}</h2>
                  <p className="text-xs text-gray-500">Store links, socials, statuses, and notes before the release is staged.</p>
                </div>
              </div>
              {editingId && (
                <Button type="button" variant="ghost" onClick={resetForm} className="text-gray-300 hover:text-white">
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Reset
                </Button>
              )}
            </div>
            {artistLimitReached && !editingId && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
                <p>
                  Your plan includes {artistLimit} artist slot{artistLimit === 1 ? '' : 's'}. Edit an existing artist or upgrade to add more.
                </p>
              </div>
            )}

            <div>
              <Label className="text-gray-300">Artist Name *</Label>
              <Input value={form.name} onChange={(e) => updateForm('name', e.target.value)} placeholder="Artist or act name" className="mt-1 bg-surface-elevated border-white/10 text-white" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-gray-300">Roster Status</Label>
                <Select value={form.status} onValueChange={(value) => updateForm('status', value)}>
                  <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {rosterStatusOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} className="text-white">
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-gray-300">Tags</Label>
                <Input value={form.tags} onChange={(e) => updateForm('tags', e.target.value)} placeholder="priority, onboarding, launch" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-gray-300">Hometown</Label>
                <Input value={form.hometown} onChange={(e) => updateForm('hometown', e.target.value)} placeholder="City, state, or region" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
              <div>
                <Label className="text-gray-300">Public Headline</Label>
                <Input value={form.headline} onChange={(e) => updateForm('headline', e.target.value)} placeholder="One-line artist description for the public profile" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
              <div className="pr-4">
                <p className="text-sm text-white font-medium">New to the roster</p>
                <p className="text-xs text-gray-400">Turn this on if this artist does not already have a DSP profile.</p>
              </div>
              <Switch checked={form.is_new_artist} onCheckedChange={(value) => updateForm('is_new_artist', value)} className="data-[state=checked]:bg-[#0070f3]" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-gray-300">Spotify URI</Label>
                <Input value={form.spotify_uri} onChange={(e) => updateForm('spotify_uri', e.target.value)} placeholder="spotify:artist:..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
              <div>
                <Label className="text-gray-300">Apple Artist ID</Label>
                <Input value={form.apple_id} onChange={(e) => updateForm('apple_id', e.target.value)} placeholder="Apple Music artist ID" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-gray-300">Instagram</Label>
                <Input value={form.instagram} onChange={(e) => updateForm('instagram', e.target.value)} placeholder="@username" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
              <div>
                <Label className="text-gray-300">TikTok</Label>
                <Input value={form.tiktok} onChange={(e) => updateForm('tiktok', e.target.value)} placeholder="@username" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-gray-300">YouTube</Label>
                <Input value={form.youtube} onChange={(e) => updateForm('youtube', e.target.value)} placeholder="Channel link" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
              <div>
                <Label className="text-gray-300">Website</Label>
                <Input value={form.website} onChange={(e) => updateForm('website', e.target.value)} placeholder="https://..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-gray-300">Press Kit URL</Label>
                <Input value={form.press_kit_url} onChange={(e) => updateForm('press_kit_url', e.target.value)} placeholder="https://..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
              <div>
                <Label className="text-gray-300">Mailing List Intro</Label>
                <Input value={form.mailing_list_intro} onChange={(e) => updateForm('mailing_list_intro', e.target.value)} placeholder="What fans get when they sign up" className="mt-1 bg-surface-elevated border-white/10 text-white text-sm" />
              </div>
            </div>

            <div>
              <Label className="text-gray-300">Notes</Label>
              <Textarea value={form.notes} onChange={(e) => updateForm('notes', e.target.value)} placeholder="Campaign notes, roster notes, preferred naming, launch timing, or profile reminders..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm h-28 resize-none" />
            </div>

            <Button type="submit" disabled={saving || !canCreateArtistProfile} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
              {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : <>{editingId ? <PencilLine className="w-4 h-4 mr-2" /> : <Plus className="w-4 h-4 mr-2" />}{editingId ? 'Update Artist' : 'Save Artist'}</>}
            </Button>
          </motion.form>

          <div className="rounded-lg border border-white/10 bg-surface p-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <Users className="w-5 h-5 text-[#0070f3]" />
                </div>
                <div>
                  <h2 className="text-white font-semibold">Saved Artist Library</h2>
                  <p className="text-xs text-gray-500">Reusable artist metadata for enterprise release prep.</p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative min-w-[220px]">
                  <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search roster..." className="pl-10 bg-surface-elevated border-white/10 text-white" />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-full sm:w-[180px] bg-surface-elevated border-white/10 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    <SelectItem value="all" className="text-white">All statuses</SelectItem>
                    {rosterStatusOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} className="text-white">
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {loading && artists.length === 0 ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
              </div>
            ) : filteredArtists.length === 0 ? (
              <div className="text-center py-16">
                <Music className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                <h3 className="text-white font-semibold mb-2">No artist profiles yet</h3>
                <p className="text-sm text-gray-500">Add your first artist on the left so the enterprise upload flow can attach releases to it.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredArtists.map((artist, index) => {
                  const statusMeta = rosterStatusOptions.find((option) => option.value === artist.status) || rosterStatusOptions[0];
                  return (
                    <motion.div
                      key={artist.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.03 }}
                      className="rounded-lg border border-white/10 bg-surface-elevated p-5"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-2">
                            <h3 className="text-white font-semibold">{artist.name}</h3>
                            <span className={`px-2 py-0.5 rounded-full text-xs border ${statusMeta.tone}`}>{statusMeta.label}</span>
                            {artist.is_new_artist && (
                              <span className="px-2 py-0.5 rounded-full text-xs bg-[#0070f3]/15 text-[#66a8ff]">New Artist</span>
                            )}
                          </div>

                          {(artist.tags || []).length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-3">
                              {artist.tags.map((tag) => (
                                <span key={tag} className="px-2 py-0.5 rounded-full text-[11px] bg-white/5 border border-white/10 text-gray-300">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-3 text-xs text-gray-400 mb-3">
                            {artist.spotify_uri && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/5 border border-white/10"><Link2 className="w-3 h-3" /> Spotify linked</span>}
                            {artist.apple_id && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/5 border border-white/10"><Link2 className="w-3 h-3" /> Apple linked</span>}
                            {artist.instagram && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Instagram</span>}
                            {artist.tiktok && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">TikTok</span>}
                            {artist.youtube && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">YouTube</span>}
                            {artist.website && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Website</span>}
                          </div>

                          <div className="grid md:grid-cols-3 gap-3 mb-3">
                            <div className="rounded-lg border border-white/10 bg-[#0d0d0d] px-3 py-3">
                              <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 mb-1">Readiness</p>
                              <p className="font-unbounded text-xl text-white">{artist.readiness?.score ?? 0}%</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-[#0d0d0d] px-3 py-3">
                              <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 mb-1">Linked Releases</p>
                              <p className="font-unbounded text-xl text-white">{artist.linked_release_count || 0}</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-[#0d0d0d] px-3 py-3">
                              <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 mb-1">Latest Release</p>
                              <p className="text-sm text-white">{artist.latest_release_date || 'None yet'}</p>
                            </div>
                          </div>

                          {(artist.readiness?.missing_items || []).length > 0 && (
                            <div className="mb-3 flex flex-wrap gap-2">
                              {artist.readiness.missing_items.map((item) => (
                                <span key={item} className="px-2 py-1 rounded-full text-[11px] border border-amber-500/30 bg-amber-500/10 text-amber-200">
                                  Missing {item}
                                </span>
                              ))}
                            </div>
                          )}

                          {(artist.spotify_uri || artist.apple_id || artist.notes) && (
                            <div className="space-y-2 text-sm">
                              {artist.spotify_uri && <p className="text-gray-400"><span className="text-gray-500">Spotify:</span> {artist.spotify_uri}</p>}
                              {artist.apple_id && <p className="text-gray-400"><span className="text-gray-500">Apple:</span> {artist.apple_id}</p>}
                              {artist.notes && <p className="text-gray-400"><span className="text-gray-500">Notes:</span> {artist.notes}</p>}
                            </div>
                          )}

                          {(artist.linked_releases_preview || []).length > 0 && (
                            <div className="mt-3 rounded-lg border border-white/10 bg-[#0d0d0d] p-3">
                              <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">Linked Releases</p>
                              <div className="space-y-2">
                                {artist.linked_releases_preview.map((release) => (
                                  <div key={release.id} className="flex items-center justify-between gap-4 text-sm">
                                    <span className="text-white truncate">{release.title}</span>
                                    <span className="text-gray-500 shrink-0">{release.release_date || release.status || 'Draft'}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex gap-2 shrink-0">
                          {artist.public_slug && (
                            <a href={`/artist/${artist.public_slug}`} target="_blank" rel="noreferrer">
                              <Button
                                type="button"
                                variant="outline"
                                className="border-[#0070f3]/30 text-[#66a8ff] hover:bg-[#0070f3]/10"
                              >
                                <Link2 className="w-4 h-4 mr-2" />
                                Public Profile
                              </Button>
                            </a>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleEdit(artist)}
                            className="border-white/10 text-white hover:bg-white/5"
                          >
                            <PencilLine className="w-4 h-4 mr-2" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleDelete(artist.id)}
                            disabled={deletingId === artist.id}
                            className="border-red-500/40 text-red-300 hover:bg-red-500/10"
                          >
                            {deletingId === artist.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="w-4 h-4 mr-2" /> Delete</>}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
          </>
        )}
      </div>
    </Shell>
  );
}
