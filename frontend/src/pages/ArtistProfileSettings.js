import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Camera, ExternalLink, Globe, ImagePlus, Instagram, Loader2, Music2, Save, ShieldCheck, Sparkles, Upload, Youtube } from 'lucide-react';
import { artistProfileAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Badge } from '../components/ui/badge';
import VerifiedBadge from '../components/VerifiedBadge';

const emptyForm = {
  name: '',
  headline: '',
  bio: '',
  hometown: '',
  profile_image_url: '',
  banner_image_url: '',
  website: '',
  instagram: '',
  tiktok: '',
  youtube: '',
};

function fieldValue(value) {
  return value || '';
}

export default function ArtistProfileSettings() {
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [verificationForm, setVerificationForm] = useState({ evidence_url: '', evidence_summary: '' });

  const publicPath = profile?.public_slug ? `/artist/${profile.public_slug}` : '';
  const verification = profile?.verification || {};
  const isVerified = Boolean(verification.verified || profile?.verified);
  const verificationStatus = verification.status || 'unverified';
  const verificationType = verification.verification_type || profile?.verification_type || 'blue';

  const completion = useMemo(() => {
    const fields = ['name', 'headline', 'bio', 'profile_image_url', 'banner_image_url'];
    const complete = fields.filter((field) => fieldValue(form[field]).trim()).length;
    return Math.round((complete / fields.length) * 100);
  }, [form]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await artistProfileAPI.getMine();
        if (!active) return;
        setProfile(data);
        setForm({
          name: fieldValue(data.name),
          headline: fieldValue(data.headline),
          bio: fieldValue(data.bio || data.notes),
          hometown: fieldValue(data.hometown),
          profile_image_url: fieldValue(data.profile_image_url),
          banner_image_url: fieldValue(data.banner_image_url),
          website: fieldValue(data.website),
          instagram: fieldValue(data.instagram),
          tiktok: fieldValue(data.tiktok),
          youtube: fieldValue(data.youtube),
        });
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load artist profile.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { data } = await artistProfileAPI.updateMine(form);
      setProfile(data);
      setMessage('Artist profile saved.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to save artist profile.');
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (kind, file) => {
    if (!file) return;
    setUploading(kind);
    setError('');
    setMessage('');
    try {
      const { data } = await artistProfileAPI.uploadImage(kind, file);
      const nextProfile = data.profile || profile;
      setProfile(nextProfile);
      setForm((current) => ({
        ...current,
        profile_image_url: fieldValue(nextProfile.profile_image_url),
        banner_image_url: fieldValue(nextProfile.banner_image_url),
      }));
      setMessage(kind === 'profile' ? 'Profile picture updated.' : 'Banner updated.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Image upload failed.');
    } finally {
      setUploading('');
    }
  };

  const requestVerification = async (event) => {
    event.preventDefault();
    setRequesting(true);
    setError('');
    setMessage('');
    try {
      const { data } = await artistProfileAPI.requestVerification(verificationForm);
      if (data.profile) setProfile(data.profile);
      setMessage(data.message || 'Verification request submitted.');
      setVerificationForm({ evidence_url: '', evidence_summary: '' });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to request verification.');
    } finally {
      setRequesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-gray-300">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#1ed760]" />
        Loading artist profile...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1ed760]/25 bg-[#1ed760]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#8ff0b2]">
            <Sparkles className="h-3.5 w-3.5" />
            Artist profile
          </div>
          <h1 className="mt-4 font-unbounded text-3xl font-bold text-white">Public artist profile</h1>
          <p className="mt-2 max-w-2xl text-gray-400">Control the artist page fans see in TRB Store: photos, banner, bio, links, and verification.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {publicPath && (
            <Link to={publicPath}>
              <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                <ExternalLink className="mr-2 h-4 w-4" />
                View public page
              </Button>
            </Link>
          )}
          <Badge className={isVerified ? 'border-[#1ed760]/30 bg-[#1ed760]/10 text-[#8ff0b2]' : 'border-white/10 bg-white/5 text-gray-300'}>
            {isVerified ? <VerifiedBadge type={verificationType} className="mr-2" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
            {isVerified ? 'Verified' : verificationStatus.replace(/_/g, ' ')}
          </Badge>
        </div>
      </div>

      {(message || error) && (
        <div className={`rounded-lg border px-4 py-3 text-sm ${error ? 'border-red-500/30 bg-red-500/10 text-red-200' : 'border-[#1ed760]/30 bg-[#1ed760]/10 text-[#9df3ba]'}`}>
          {error || message}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <form onSubmit={saveProfile} className="space-y-6">
          <section className="overflow-hidden rounded-lg border border-white/10 bg-[#121212]">
            <div className="relative h-56 bg-[#181818]">
              {form.banner_image_url ? (
                <img src={form.banner_image_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,#172554,#111827,#064e3b)]">
                  <ImagePlus className="h-12 w-12 text-white/35" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <label className="absolute right-4 top-4 inline-flex cursor-pointer items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold text-white backdrop-blur hover:bg-black/85">
                {uploading === 'banner' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                Banner
                <input type="file" accept="image/*" className="hidden" onChange={(event) => uploadImage('banner', event.target.files?.[0])} />
              </label>
              <div className="absolute -bottom-14 left-6">
                <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-[#121212] bg-[#242424]">
                  {form.profile_image_url ? (
                    <img src={form.profile_image_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Music2 className="h-9 w-9 text-white/35" />
                    </div>
                  )}
                </div>
                <label className="absolute bottom-0 right-0 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#1ed760] text-black shadow-lg hover:bg-[#3be477]">
                  {uploading === 'profile' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  <input type="file" accept="image/*" className="hidden" onChange={(event) => uploadImage('profile', event.target.files?.[0])} />
                </label>
              </div>
            </div>

            <div className="space-y-5 px-6 pb-6 pt-20">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="artist-name" className="text-gray-300">Artist name</Label>
                  <Input id="artist-name" value={form.name} onChange={(event) => updateField('name', event.target.value)} className="mt-2 border-white/10 bg-[#181818] text-white" />
                </div>
                <div>
                  <Label htmlFor="hometown" className="text-gray-300">Hometown</Label>
                  <Input id="hometown" value={form.hometown} onChange={(event) => updateField('hometown', event.target.value)} className="mt-2 border-white/10 bg-[#181818] text-white" />
                </div>
              </div>
              <div>
                <Label htmlFor="headline" className="text-gray-300">Headline</Label>
                <Input id="headline" value={form.headline} onChange={(event) => updateField('headline', event.target.value)} placeholder="A short one-line artist description" className="mt-2 border-white/10 bg-[#181818] text-white" />
              </div>
              <div>
                <Label htmlFor="bio" className="text-gray-300">Artist description</Label>
                <Textarea id="bio" value={form.bio} onChange={(event) => updateField('bio', event.target.value)} rows={7} className="mt-2 resize-none border-white/10 bg-[#181818] text-white" />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="website" className="text-gray-300">Website</Label>
                  <Input id="website" value={form.website} onChange={(event) => updateField('website', event.target.value)} className="mt-2 border-white/10 bg-[#181818] text-white" />
                </div>
                <div>
                  <Label htmlFor="instagram" className="text-gray-300">Instagram</Label>
                  <Input id="instagram" value={form.instagram} onChange={(event) => updateField('instagram', event.target.value)} className="mt-2 border-white/10 bg-[#181818] text-white" />
                </div>
                <div>
                  <Label htmlFor="tiktok" className="text-gray-300">TikTok</Label>
                  <Input id="tiktok" value={form.tiktok} onChange={(event) => updateField('tiktok', event.target.value)} className="mt-2 border-white/10 bg-[#181818] text-white" />
                </div>
                <div>
                  <Label htmlFor="youtube" className="text-gray-300">YouTube</Label>
                  <Input id="youtube" value={form.youtube} onChange={(event) => updateField('youtube', event.target.value)} className="mt-2 border-white/10 bg-[#181818] text-white" />
                </div>
              </div>
              <Button type="submit" disabled={saving} className="rounded-full bg-[#1ed760] font-bold text-black hover:bg-[#3be477]">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save profile
              </Button>
            </div>
          </section>
        </form>

        <aside className="space-y-6">
          <section className="rounded-lg border border-white/10 bg-[#121212] p-5">
            <h2 className="font-unbounded text-xl text-white">Profile strength</h2>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#1ed760]" style={{ width: `${completion}%` }} />
            </div>
            <p className="mt-3 text-sm text-gray-400">{completion}% complete</p>
          </section>

          <section className="rounded-lg border border-white/10 bg-[#121212] p-5">
            <div className="flex items-center gap-3">
              <BadgeCheck className="h-5 w-5 text-[#1ed760]" />
              <h2 className="font-unbounded text-xl text-white">Request verification</h2>
            </div>
            <p className="mt-3 text-sm leading-6 text-gray-400">Submit proof that this artist profile belongs to you. The team reviews the request before a blue artist badge is granted.</p>
            {verification.latest_application && (
              <div className="mt-4 rounded-lg border border-white/10 bg-black/25 p-3 text-sm text-gray-300">
                Latest request: <span className="font-semibold capitalize text-white">{verification.latest_application.status}</span>
              </div>
            )}
            <form onSubmit={requestVerification} className="mt-4 space-y-3">
              <Input value={verificationForm.evidence_url} onChange={(event) => setVerificationForm((current) => ({ ...current, evidence_url: event.target.value }))} placeholder="Evidence link" className="border-white/10 bg-[#181818] text-white" />
              <Textarea value={verificationForm.evidence_summary} onChange={(event) => setVerificationForm((current) => ({ ...current, evidence_summary: event.target.value }))} placeholder="Explain what proves this artist profile is yours" rows={5} className="resize-none border-white/10 bg-[#181818] text-white" />
              <Button type="submit" disabled={requesting || isVerified} className="w-full rounded-full bg-white font-bold text-black hover:bg-gray-200">
                {requesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                {isVerified ? 'Already verified' : 'Submit request'}
              </Button>
            </form>
          </section>

          <section className="rounded-lg border border-white/10 bg-[#121212] p-5">
            <h2 className="font-unbounded text-xl text-white">Public links</h2>
            <div className="mt-4 space-y-2 text-sm text-gray-300">
              <div className="flex items-center gap-2"><Globe className="h-4 w-4 text-gray-500" /> {form.website || 'No website yet'}</div>
              <div className="flex items-center gap-2"><Instagram className="h-4 w-4 text-gray-500" /> {form.instagram || 'No Instagram yet'}</div>
              <div className="flex items-center gap-2"><Youtube className="h-4 w-4 text-gray-500" /> {form.youtube || 'No YouTube yet'}</div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
