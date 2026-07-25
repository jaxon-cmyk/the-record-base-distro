import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Disc3,
  Info,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { useAuth } from '../contexts/AuthContext';
import { isManualReviewActive } from '../lib/manualReview';
import { releasesAPI } from '../lib/api';

const makeTrack = () => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  title: '',
  version: '',
  isrc: '',
  isExplicit: false,
  isInstrumental: false,
});

const formatDateInput = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const defaultTargetDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 28);
  return formatDateInput(date);
};

const normalizeUpc = (value) => String(value || '').replace(/\D/g, '').slice(0, 14);
const normalizeIsrc = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

const FieldLabel = ({ children, required = false }) => (
  <span className="text-sm font-medium text-gray-200">
    {children}{required && <span className="ml-1 text-[#66a8ff]">*</span>}
  </span>
);

export default function CatalogMigration() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const manualReviewLocked = isManualReviewActive(user);
  const [currentDistributor, setCurrentDistributor] = useState('');
  const [releaseTitle, setReleaseTitle] = useState('');
  const [primaryArtist, setPrimaryArtist] = useState('');
  const [releaseFormat, setReleaseFormat] = useState('Single');
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('English');
  const [targetReleaseDate, setTargetReleaseDate] = useState(defaultTargetDate);
  const [originalReleaseDate, setOriginalReleaseDate] = useState('');
  const [upc, setUpc] = useState('');
  const [labelName, setLabelName] = useState('');
  const [sourceReleaseUrl, setSourceReleaseUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [tracks, setTracks] = useState([makeTrack()]);
  const [mastersConfirmed, setMastersConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const completedTrackCount = useMemo(
    () => tracks.filter((track) => track.title.trim() && normalizeIsrc(track.isrc).length === 12).length,
    [tracks],
  );

  const updateTrack = (key, field, value) => {
    setTracks((current) => current.map((track) => (
      track.key === key ? { ...track, [field]: value } : track
    )));
  };

  const addTrack = () => setTracks((current) => [...current, makeTrack()]);

  const removeTrack = (key) => {
    setTracks((current) => (current.length > 1 ? current.filter((track) => track.key !== key) : current));
  };

  const validate = () => {
    if (!currentDistributor.trim()) return 'Enter the distributor that currently has this release.';
    if (!releaseTitle.trim()) return 'Enter the release title.';
    if (!primaryArtist.trim()) return 'Enter the primary artist.';
    if (!genre.trim()) return 'Enter the release genre.';
    if (!language.trim()) return 'Enter the release language.';
    if (!originalReleaseDate) return 'Enter the original release date.';
    if (!targetReleaseDate) return 'Choose a target release date.';
    if (originalReleaseDate >= targetReleaseDate) return 'The original release date must be before the target release date.';
    if (![8, 12, 13, 14].includes(upc.length)) return 'UPC must contain 8, 12, 13, or 14 numbers.';
    if (!tracks.length) return 'Add at least one track.';
    const incompleteTrackIndex = tracks.findIndex((track) => !track.title.trim() || normalizeIsrc(track.isrc).length !== 12);
    if (incompleteTrackIndex >= 0) return `Track ${incompleteTrackIndex + 1} needs a title and a 12-character ISRC.`;
    const isrcs = tracks.map((track) => normalizeIsrc(track.isrc));
    if (new Set(isrcs).size !== isrcs.length) return 'Each track must use a different ISRC.';
    if (!mastersConfirmed) return 'Confirm that you can upload the exact original masters and artwork.';
    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const { data } = await releasesAPI.createCatalogMigration({
        current_distributor: currentDistributor.trim(),
        release_title: releaseTitle.trim(),
        primary_artist: primaryArtist.trim(),
        release_format: releaseFormat,
        genre: genre.trim(),
        language: language.trim(),
        target_release_date: targetReleaseDate,
        original_release_date: originalReleaseDate,
        upc,
        label_name: labelName.trim() || undefined,
        source_release_url: sourceReleaseUrl.trim() || undefined,
        notes: notes.trim() || undefined,
        tracks: tracks.map((track) => ({
          title: track.title.trim(),
          version: track.version.trim() || undefined,
          isrc: normalizeIsrc(track.isrc),
          is_explicit: track.isExplicit,
          is_instrumental: track.isInstrumental,
        })),
      });
      navigate(`/upload?releaseId=${encodeURIComponent(data.id)}&migration=1`, {
        state: {
          successMessage: 'Migration draft created. The transfer is not finished yet—complete every section below, including artwork, original masters, artist mapping, credits, licensing, stores, disclosures, and rights certification.',
        },
      });
    } catch (err) {
      console.error('Failed to create catalog migration:', err);
      setError(err.response?.data?.detail || 'Could not create the migration draft. Please try again.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link to="/music" className="mb-4 inline-flex items-center text-sm text-gray-400 transition-colors hover:text-white">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to music catalog
            </Link>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0070f3]/15">
                <Disc3 className="h-5 w-5 text-[#66a8ff]" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-[#66a8ff]">Catalog migration</p>
                <h1 className="mt-1 font-unbounded text-2xl font-bold text-white sm:text-3xl">Move an existing release to TRB</h1>
              </div>
            </div>
            <p className="mt-4 max-w-3xl text-sm leading-6 text-gray-400">
              Enter the identifiers from your current catalog. TRB will create a normal editable transfer draft; it will not query a streaming service or copy catalog data automatically.
            </p>
          </div>
        </div>

        <ManualReviewNotice user={user} compact className="mb-6" />

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200" role="alert">
            {error}
          </div>
        )}

        <div className="mb-6 grid gap-3 md:grid-cols-4">
          {[
            ['1', 'Enter catalog data', 'Copy identifiers from your current distributor.'],
            ['2', 'Upload exact assets', 'Add the original masters and artwork in the editor.'],
            ['3', 'Finish and submit', 'Complete credits, rights, stores, and QC fields.'],
            ['4', 'Keep the old release live', 'Request the old takedown only after the migration is live.'],
          ].map(([number, title, description]) => (
            <div key={number} className="rounded-xl border border-white/10 bg-surface p-4">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0070f3]/15 text-xs font-semibold text-[#66a8ff]">{number}</span>
              <p className="mt-3 text-sm font-semibold text-white">{title}</p>
              <p className="mt-1 text-xs leading-5 text-gray-500">{description}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="rounded-xl border border-white/10 bg-surface p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#66a8ff]" />
              <div>
                <h2 className="font-unbounded text-lg text-white">Existing release</h2>
                <p className="mt-1 text-sm text-gray-400">Use the UPC, dates, and naming that are already attached to the live release.</p>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <label className="space-y-2">
                <FieldLabel required>Current distributor</FieldLabel>
                <Input value={currentDistributor} onChange={(event) => setCurrentDistributor(event.target.value)} placeholder="Example: DistroKid or TuneCore" className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>Release title</FieldLabel>
                <Input value={releaseTitle} onChange={(event) => setReleaseTitle(event.target.value)} placeholder="Exact existing release title" className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>Primary artist</FieldLabel>
                <Input value={primaryArtist} onChange={(event) => setPrimaryArtist(event.target.value)} placeholder="Exact artist name" className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>Release type</FieldLabel>
                <Select value={releaseFormat} onValueChange={setReleaseFormat}>
                  <SelectTrigger className="border-white/10 bg-black/20 text-white"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Single">Single</SelectItem>
                    <SelectItem value="EP">EP</SelectItem>
                    <SelectItem value="Album">Album</SelectItem>
                    <SelectItem value="Compilation">Compilation</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-2">
                <FieldLabel required>Genre</FieldLabel>
                <Input value={genre} onChange={(event) => setGenre(event.target.value)} placeholder="Example: Hip-Hop/Rap" className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>Language</FieldLabel>
                <Input value={language} onChange={(event) => setLanguage(event.target.value)} placeholder="Example: English" className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>UPC / EAN</FieldLabel>
                <Input inputMode="numeric" value={upc} onChange={(event) => setUpc(normalizeUpc(event.target.value))} placeholder="Numbers only" className="border-white/10 bg-black/20 font-mono text-white" />
                <span className="block text-xs text-gray-500">Keep the existing code so stores can match the release.</span>
              </label>
              <label className="space-y-2">
                <FieldLabel>Label or imprint</FieldLabel>
                <Input value={labelName} onChange={(event) => setLabelName(event.target.value)} placeholder="Optional" className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>Original release date</FieldLabel>
                <Input type="date" value={originalReleaseDate} max={targetReleaseDate || undefined} onChange={(event) => setOriginalReleaseDate(event.target.value)} className="border-white/10 bg-black/20 text-white" />
              </label>
              <label className="space-y-2">
                <FieldLabel required>Target release date</FieldLabel>
                <Input type="date" value={targetReleaseDate} min={formatDateInput(new Date())} onChange={(event) => setTargetReleaseDate(event.target.value)} className="border-white/10 bg-black/20 text-white" />
                <span className="block text-xs text-gray-500">Choose when the TRB-delivered version should go live.</span>
              </label>
              <label className="space-y-2 md:col-span-2">
                <FieldLabel>Existing release link</FieldLabel>
                <Input type="url" value={sourceReleaseUrl} onChange={(event) => setSourceReleaseUrl(event.target.value)} placeholder="https://... (reference only)" className="border-white/10 bg-black/20 text-white" />
                <span className="block text-xs text-gray-500">This is saved for the QC team as a reference. TRB does not fetch metadata from it.</span>
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-surface p-5 sm:p-6">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-unbounded text-lg text-white">Track identifiers</h2>
                <p className="mt-1 text-sm text-gray-400">Enter every track in order and keep each existing ISRC.</p>
              </div>
              <div className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-400">
                {completedTrackCount} of {tracks.length} ready
              </div>
            </div>

            <div className="space-y-4">
              {tracks.map((track, index) => (
                <div key={track.key} className="rounded-xl border border-white/10 bg-black/20 p-4">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-white">Track {index + 1}</p>
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeTrack(track.key)} disabled={tracks.length === 1} className="text-gray-500 hover:bg-red-500/10 hover:text-red-300" aria-label={`Remove track ${index + 1}`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="grid gap-4 md:grid-cols-[1fr_0.65fr_0.8fr]">
                    <label className="space-y-2">
                      <FieldLabel required>Track title</FieldLabel>
                      <Input value={track.title} onChange={(event) => updateTrack(track.key, 'title', event.target.value)} placeholder="Exact track title" className="border-white/10 bg-surface text-white" />
                    </label>
                    <label className="space-y-2">
                      <FieldLabel>Version</FieldLabel>
                      <Input value={track.version} onChange={(event) => updateTrack(track.key, 'version', event.target.value)} placeholder="Radio Edit, Remix..." className="border-white/10 bg-surface text-white" />
                    </label>
                    <label className="space-y-2">
                      <FieldLabel required>ISRC</FieldLabel>
                      <Input value={track.isrc} onChange={(event) => updateTrack(track.key, 'isrc', normalizeIsrc(event.target.value))} placeholder="USABC1234567" className="border-white/10 bg-surface font-mono uppercase text-white" />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-5">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-300">
                      <Checkbox checked={track.isExplicit} onCheckedChange={(checked) => updateTrack(track.key, 'isExplicit', Boolean(checked))} />
                      Explicit
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-300">
                      <Checkbox checked={track.isInstrumental} onCheckedChange={(checked) => updateTrack(track.key, 'isInstrumental', Boolean(checked))} />
                      Instrumental
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <Button type="button" variant="outline" onClick={addTrack} className="mt-4 border-white/10 text-white hover:bg-white/5">
              <Plus className="mr-2 h-4 w-4" />
              Add track
            </Button>
          </section>

          <section className="rounded-xl border border-white/10 bg-surface p-5 sm:p-6">
            <h2 className="font-unbounded text-lg text-white">Handoff notes</h2>
            <p className="mt-1 text-sm text-gray-400">Add anything the QC team should know about this move.</p>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional catalog migration notes" className="mt-4 min-h-28 border-white/10 bg-black/20 text-white" />

            <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-[#0070f3]/25 bg-[#0070f3]/10 p-4">
              <Checkbox checked={mastersConfirmed} onCheckedChange={(checked) => setMastersConfirmed(Boolean(checked))} className="mt-0.5" />
              <span>
                <span className="flex items-center gap-2 text-sm font-medium text-white">
                  <ShieldCheck className="h-4 w-4 text-[#66a8ff]" />
                  I can upload the exact original masters and artwork.
                </span>
                <span className="mt-1 block text-xs leading-5 text-blue-100/70">Next, the full release editor will require the artwork, one original master per track, artist mappings, songwriter and production credits, licensing, stores, disclosures, and rights confirmation before QC submission.</span>
              </span>
            </label>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Creating this form does not take down the old release.
            </div>
            <Button type="submit" disabled={submitting || manualReviewLocked} className="bg-[#0070f3] px-6 text-white hover:bg-[#328bf6]">
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
              {submitting ? 'Preparing full upload...' : 'Continue to assets and credits'}
            </Button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
