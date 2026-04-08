import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { enterpriseArtistsAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Switch } from '../components/ui/switch';
import { Loader2, Plus, Trash2, Users, Link2, Music } from 'lucide-react';
import { motion } from 'framer-motion';

const initialForm = {
  name: '',
  spotify_uri: '',
  apple_id: '',
  instagram: '',
  tiktok: '',
  youtube: '',
  website: '',
  notes: '',
  is_new_artist: false,
};

export default function EnterpriseArtists() {
  const { user } = useAuth();
  const [artists, setArtists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState(initialForm);

  const isEnterprise = user?.plan === 'enterprise' || ['owner', 'admin', 'qc_officer', 'support_agent'].includes(user?.role);

  useEffect(() => {
    if (isEnterprise) {
      loadArtists();
    }
  }, [isEnterprise]);

  const loadArtists = async () => {
    setLoading(true);
    try {
      const { data } = await enterpriseArtistsAPI.getAll();
      setArtists(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load enterprise artists.');
    } finally {
      setLoading(false);
    }
  };

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.name.trim()) {
      setError('Artist name is required.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await enterpriseArtistsAPI.create(form);
      setArtists((current) => [data, ...current]);
      setForm(initialForm);
      setSuccess('Artist profile saved.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save artist profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (artistId) => {
    setDeletingId(artistId);
    setError('');
    setSuccess('');
    try {
      await enterpriseArtistsAPI.delete(artistId);
      setArtists((current) => current.filter((artist) => artist.id !== artistId));
      setSuccess('Artist profile removed.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete artist profile.');
    } finally {
      setDeletingId('');
    }
  };

  if (!isEnterprise) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">
              Enterprise Artists
            </h1>
            <p className="text-gray-400 mt-1 max-w-2xl">
              Build a ready-to-release artist roster with profile links and notes so your team can move faster when it is time to upload.
            </p>
          </div>
          <div className="rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/10 px-4 py-3">
            <p className="text-sm text-blue-100">
              Saved artist profiles flow into the upload artist library for Enterprise accounts.
            </p>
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

        <div className="grid xl:grid-cols-[420px_minmax(0,1fr)] gap-8">
          <motion.form
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            onSubmit={handleCreate}
            className="rounded-lg border border-white/10 bg-surface p-6 space-y-4"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <Plus className="w-5 h-5 text-[#0070f3]" />
              </div>
              <div>
                <h2 className="text-white font-semibold">Add Artist Profile</h2>
                <p className="text-xs text-gray-500">Store links, socials, and notes before release setup.</p>
              </div>
            </div>

            <div>
              <Label className="text-gray-300">Artist Name *</Label>
              <Input value={form.name} onChange={(e) => updateForm('name', e.target.value)} placeholder="Artist or act name" className="mt-1 bg-surface-elevated border-white/10 text-white" />
            </div>

            <div className="flex items-center justify-between rounded-lg bg-surface-elevated border border-white/10 px-4 py-3">
              <div className="pr-4">
                <p className="text-sm text-white font-medium">Brand New Artist</p>
                <p className="text-xs text-gray-400">Turn this on if this artist has no existing DSP profile yet.</p>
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

            <div>
              <Label className="text-gray-300">Notes</Label>
              <Textarea value={form.notes} onChange={(e) => updateForm('notes', e.target.value)} placeholder="Campaign notes, roster notes, preferred naming, or profile reminders..." className="mt-1 bg-surface-elevated border-white/10 text-white text-sm h-28 resize-none" />
            </div>

            <Button type="submit" disabled={saving} className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white">
              {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : <><Plus className="w-4 h-4 mr-2" /> Save Artist</>}
            </Button>
          </motion.form>

          <div className="rounded-lg border border-white/10 bg-surface p-6">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                <Users className="w-5 h-5 text-[#0070f3]" />
              </div>
              <div>
                <h2 className="text-white font-semibold">Saved Artist Roster</h2>
                <p className="text-xs text-gray-500">Reusable artist metadata for Enterprise release prep.</p>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
              </div>
            ) : artists.length === 0 ? (
              <div className="text-center py-16">
                <Music className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                <h3 className="text-white font-semibold mb-2">No artist profiles yet</h3>
                <p className="text-sm text-gray-500">Add your first artist on the left so your roster is ready for upload.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {artists.map((artist, index) => (
                  <motion.div
                    key={artist.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.03 }}
                    className="rounded-lg border border-white/10 bg-surface-elevated p-5"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <h3 className="text-white font-semibold">{artist.name}</h3>
                          {artist.is_new_artist && (
                            <span className="px-2 py-0.5 rounded-full text-xs bg-[#0070f3]/15 text-[#66a8ff]">New Artist</span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-3 text-xs text-gray-400 mb-3">
                          {artist.spotify_uri && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/5 border border-white/10"><Link2 className="w-3 h-3" /> Spotify linked</span>}
                          {artist.apple_id && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/5 border border-white/10"><Link2 className="w-3 h-3" /> Apple linked</span>}
                          {artist.instagram && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Instagram</span>}
                          {artist.tiktok && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">TikTok</span>}
                          {artist.youtube && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">YouTube</span>}
                          {artist.website && <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10">Website</span>}
                        </div>

                        {(artist.spotify_uri || artist.apple_id || artist.notes) && (
                          <div className="space-y-2 text-sm">
                            {artist.spotify_uri && <p className="text-gray-400"><span className="text-gray-500">Spotify:</span> {artist.spotify_uri}</p>}
                            {artist.apple_id && <p className="text-gray-400"><span className="text-gray-500">Apple:</span> {artist.apple_id}</p>}
                            {artist.notes && <p className="text-gray-400"><span className="text-gray-500">Notes:</span> {artist.notes}</p>}
                          </div>
                        )}
                      </div>

                      <Button
                        variant="outline"
                        onClick={() => handleDelete(artist.id)}
                        disabled={deletingId === artist.id}
                        className="border-red-500/40 text-red-300 hover:bg-red-500/10 shrink-0"
                      >
                        {deletingId === artist.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="w-4 h-4 mr-2" /> Delete</>}
                      </Button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
