import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Disc3,
  FileAudio,
  Info,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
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
const normalizeMatchText = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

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
  const [spotifyArtworkConfirmed, setSpotifyArtworkConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [spotifyQuery, setSpotifyQuery] = useState('');
  const [spotifyReleaseQuery, setSpotifyReleaseQuery] = useState('');
  const [spotifyArtists, setSpotifyArtists] = useState([]);
  const [spotifyAlbums, setSpotifyAlbums] = useState([]);
  const [selectedSpotifyArtist, setSelectedSpotifyArtist] = useState(null);
  const [selectedSpotifyRelease, setSelectedSpotifyRelease] = useState(null);
  const [selectedSpotifyAlbums, setSelectedSpotifyAlbums] = useState([]);
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyError, setSpotifyError] = useState('');
  const [transferStep, setTransferStep] = useState(1);
  const [trackAudioFiles, setTrackAudioFiles] = useState({});
  const [pendingAudioTrackKey, setPendingAudioTrackKey] = useState(null);
  const [editingTrackKey, setEditingTrackKey] = useState(null);
  const [editTrackTab, setEditTrackTab] = useState('information');
  const [editTrackDraft, setEditTrackDraft] = useState(null);
  const [catalogScan, setCatalogScan] = useState(null);
  const [catalogScanning, setCatalogScanning] = useState(false);
  const audioInputRef = useRef(null);

  useEffect(() => {
    const query = spotifyQuery.trim();
    if (query.length < 2 || selectedSpotifyArtist) {
      if (!selectedSpotifyArtist) setSpotifyArtists([]);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      setSpotifyLoading(true);
      setSpotifyError('');
      try {
        const { data } = await releasesAPI.searchSpotifyTransferCatalog({ kind: 'artists', q: query });
        setSpotifyArtists(data.artists || []);
      } catch (err) {
        setSpotifyArtists([]);
        setSpotifyError(err.response?.data?.detail || 'Spotify search is not available yet.');
      } finally {
        setSpotifyLoading(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [spotifyQuery, selectedSpotifyArtist]);

  const chooseSpotifyArtist = async (artist) => {
    setSelectedSpotifyArtist(artist);
    setSpotifyQuery(artist.name);
    setSpotifyArtists([]);
    setSpotifyAlbums([]);
    setSelectedSpotifyRelease(null);
    setSelectedSpotifyAlbums([]);
    setSpotifyReleaseQuery('');
    setTransferStep(2);
    setSpotifyLoading(true);
    setSpotifyError('');
    try {
      const { data } = await releasesAPI.searchSpotifyTransferCatalog({ kind: 'albums', spotify_id: artist.id });
      setSpotifyAlbums(data.albums || []);
    } catch (err) {
      setSpotifyError(err.response?.data?.detail || 'Could not load releases for this artist.');
    } finally {
      setSpotifyLoading(false);
    }
  };

  const toggleSpotifyAlbum = (album) => {
    setSelectedSpotifyAlbums((current) => current.some((item) => item.id === album.id)
      ? current.filter((item) => item.id !== album.id)
      : [...current, album]);
  };

  const loadSpotifyRelease = async (album) => {
    const { data } = await releasesAPI.searchSpotifyTransferCatalog({ kind: 'release', spotify_id: album.id });
    return data.release;
  };

  const scanEntireArtistCatalog = async () => {
    if (!selectedSpotifyArtist || !spotifyAlbums.length) return;
    setCatalogScanning(true);
    setSpotifyError('');
    try {
      const [{ data: existingReleases }, releaseDetails] = await Promise.all([
        releasesAPI.getAll(undefined, true, 500),
        Promise.all(spotifyAlbums.map(async (album) => ({ album, release: await loadSpotifyRelease(album) }))),
      ]);
      const existing = Array.isArray(existingReleases) ? existingReleases : [];
      const items = releaseDetails.map(({ album, release }) => {
        const spotifyUpc = normalizeUpc(release?.upc || album.upc);
        const spotifyIsrcs = new Set((release?.tracks || []).map((track) => normalizeIsrc(track.isrc)).filter(Boolean));
        const match = existing.find((candidate) => {
          const candidateUpc = normalizeUpc(candidate.upc || candidate.original_upc);
          const candidateIsrcs = (candidate.tracks || []).map((track) => normalizeIsrc(track.isrc)).filter(Boolean);
          return (spotifyUpc && candidateUpc === spotifyUpc) || candidateIsrcs.some((isrc) => spotifyIsrcs.has(isrc));
        });
        return {
          album,
          release,
          status: match ? 'existing' : 'new',
          matchedRelease: match || null,
          selected: !match,
        };
      });
      setCatalogScan({ items, existingCount: items.filter((item) => item.status === 'existing').length, newCount: items.filter((item) => item.status === 'new').length });
      const newAlbums = items.filter((item) => item.status === 'new').map((item) => item.album);
      setSelectedSpotifyAlbums(newAlbums);
      if (newAlbums.length) await chooseSpotifyRelease(newAlbums[0]);
    } catch (err) {
      setSpotifyError(err.response?.data?.detail || err.message || 'Could not scan this artist catalog.');
    } finally {
      setCatalogScanning(false);
    }
  };

  const toggleCatalogImport = (albumId) => {
    if (!catalogScan) return;
    const items = catalogScan.items.map((item) => item.album.id === albumId && item.status === 'new' ? { ...item, selected: !item.selected } : item);
    setCatalogScan({ ...catalogScan, items });
    setSelectedSpotifyAlbums(items.filter((item) => item.selected).map((item) => item.album));
  };

  const chooseSpotifyRelease = async (album) => {
    setSpotifyLoading(true);
    setSpotifyError('');
    try {
      const release = await loadSpotifyRelease(album);
    setSelectedSpotifyRelease(release);
      setTransferStep(3);
      setReleaseTitle(release.name || '');
      setPrimaryArtist((release.artists || []).map((artist) => artist.name).filter(Boolean).join(', '));
      setReleaseFormat(release.album_type === 'album' ? 'Album' : release.album_type === 'compilation' ? 'Compilation' : 'Single');
      setOriginalReleaseDate(release.release_date || '');
      setUpc(normalizeUpc(release.upc));
      setLabelName(release.label || '');
      setSourceReleaseUrl(release.url || '');
      const importedTracks = (release.tracks || []).map((track) => ({ ...makeTrack(), ...track, isrc: normalizeIsrc(track.isrc) }));
      setTracks(importedTracks.length ? importedTracks : [makeTrack()]);
    } catch (err) {
      setSpotifyError(err.response?.data?.detail || 'Could not load this Spotify release.');
    } finally {
      setSpotifyLoading(false);
    }
  };

  const switchSpotifyRelease = async (album) => {
    setSelectedSpotifyAlbums([album]);
    await chooseSpotifyRelease(album);
  };

  const resetSpotifySelection = () => {
    setSelectedSpotifyArtist(null);
    setSelectedSpotifyRelease(null);
    setSelectedSpotifyAlbums([]);
    setSpotifyAlbums([]);
    setSpotifyArtists([]);
    setSpotifyQuery('');
    setSpotifyReleaseQuery('');
    setTransferStep(1);
  };

  const filteredSpotifyAlbums = useMemo(() => {
    const query = spotifyReleaseQuery.trim().toLowerCase();
    if (!query) return spotifyAlbums;
    return spotifyAlbums.filter((album) => String(album.name || '').toLowerCase().includes(query));
  }, [spotifyAlbums, spotifyReleaseQuery]);

  const continueWithSelectedReleases = async () => {
    if (!selectedSpotifyAlbums.length) return;
    await chooseSpotifyRelease(selectedSpotifyAlbums[0]);
  };

  const completedTrackCount = useMemo(
    () => tracks.filter((track) => track.title.trim() && normalizeIsrc(track.isrc).length === 12).length,
    [tracks],
  );

  const spotifyMatchReport = useMemo(() => {
    if (!selectedSpotifyRelease) return [];
    const spotifyArtists = (selectedSpotifyRelease.artists || []).map((artist) => artist.name).filter(Boolean).join(', ');
    const spotifyTracks = selectedSpotifyRelease.tracks || [];
    const enteredIsrcs = tracks.map((track) => normalizeIsrc(track.isrc));
    const spotifyIsrcs = spotifyTracks.map((track) => normalizeIsrc(track.isrc));
    return [
      { label: 'Release title', value: releaseTitle || 'Missing', status: normalizeMatchText(releaseTitle) === normalizeMatchText(selectedSpotifyRelease.name) ? 'match' : releaseTitle ? 'review' : 'missing' },
      { label: 'Primary artist', value: primaryArtist || 'Missing', status: normalizeMatchText(primaryArtist) === normalizeMatchText(spotifyArtists) ? 'match' : primaryArtist ? 'review' : 'missing' },
      { label: 'UPC / EAN', value: upc || 'Missing', status: normalizeUpc(upc) && normalizeUpc(upc) === normalizeUpc(selectedSpotifyRelease.upc) ? 'match' : upc ? 'review' : 'missing' },
      { label: 'Original release date', value: originalReleaseDate || 'Missing', status: originalReleaseDate === selectedSpotifyRelease.release_date ? 'match' : originalReleaseDate ? 'review' : 'missing' },
      { label: 'Track count', value: `${tracks.length} entered · ${spotifyTracks.length} on Spotify`, status: tracks.length === spotifyTracks.length ? 'match' : 'review' },
      { label: 'Track ISRCs', value: `${enteredIsrcs.filter((isrc) => spotifyIsrcs.includes(isrc)).length} of ${spotifyIsrcs.length} match`, status: enteredIsrcs.length === spotifyIsrcs.length && enteredIsrcs.every((isrc) => spotifyIsrcs.includes(isrc)) ? 'match' : 'review' },
    ];
  }, [originalReleaseDate, primaryArtist, releaseTitle, selectedSpotifyRelease, tracks, upc]);

  const updateTrack = (key, field, value) => {
    setTracks((current) => current.map((track) => (
      track.key === key ? { ...track, [field]: value } : track
    )));
  };

  const openTrackEditor = (track) => {
    setEditingTrackKey(track.key);
    setEditTrackTab('information');
    setEditTrackDraft({ title: track.title || '', version: track.version || '', isExplicit: Boolean(track.isExplicit ?? track.is_explicit), isInstrumental: Boolean(track.isInstrumental ?? track.is_instrumental) });
  };

  const saveTrackEditor = () => {
    if (!editingTrackKey || !editTrackDraft) return;
    setTracks((current) => current.map((track) => (track.key === editingTrackKey ? { ...track, ...editTrackDraft } : track)));
    setEditingTrackKey(null);
    setEditTrackDraft(null);
  };

  const chooseAudioFile = (trackKey) => {
    setPendingAudioTrackKey(trackKey);
    audioInputRef.current?.click();
  };

  const handleAudioFile = (event) => {
    const [file] = Array.from(event.target.files || []);
    if (file && pendingAudioTrackKey) setTrackAudioFiles((current) => ({ ...current, [pendingAudioTrackKey]: file }));
    event.target.value = '';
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
    if (selectedSpotifyRelease?.image_url && !spotifyArtworkConfirmed) return 'Confirm that you own or are authorized to use the selected Spotify artwork.';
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
      const selectedDetails = selectedSpotifyAlbums.length > 1
        ? await Promise.all(selectedSpotifyAlbums.map((album) => album.id === selectedSpotifyRelease?.id ? selectedSpotifyRelease : loadSpotifyRelease(album)))
        : [selectedSpotifyRelease];
      const created = [];
      for (const release of selectedDetails) {
        const releaseTracks = release?.id === selectedSpotifyRelease?.id ? tracks : (release?.tracks || []);
        const releaseUpc = release?.id === selectedSpotifyRelease?.id ? upc : normalizeUpc(release?.upc);
        const releaseTitleValue = release?.id === selectedSpotifyRelease?.id ? releaseTitle : (release?.name || '');
        const releaseArtistValue = release?.id === selectedSpotifyRelease?.id ? primaryArtist : (release?.artists || []).map((artist) => artist.name).filter(Boolean).join(', ');
        const releaseDateValue = release?.id === selectedSpotifyRelease?.id ? originalReleaseDate : (release?.release_date || '');
        if (!releaseTitleValue || !releaseArtistValue || !releaseDateValue || ![8, 12, 13, 14].includes(releaseUpc.length) || !releaseTracks.length || releaseTracks.some((track) => !track.title?.trim() || normalizeIsrc(track.isrc).length !== 12)) {
          throw new Error(`"${releaseTitleValue || 'A selected release'}" is missing a UPC, original date, or complete track ISRCs.`);
        }
        const { data } = await releasesAPI.createCatalogMigration({
          current_distributor: currentDistributor.trim(), release_title: releaseTitleValue, primary_artist: releaseArtistValue,
          release_format: release?.id === selectedSpotifyRelease?.id ? releaseFormat : (release.album_type === 'album' ? 'Album' : release.album_type === 'compilation' ? 'Compilation' : 'Single'),
          genre: genre.trim(), language: language.trim(), target_release_date: targetReleaseDate, original_release_date: releaseDateValue,
          upc: releaseUpc, label_name: release?.id === selectedSpotifyRelease?.id ? (labelName.trim() || undefined) : (release.label || undefined),
          source_release_url: release?.id === selectedSpotifyRelease?.id ? (sourceReleaseUrl.trim() || undefined) : (release.url || undefined),
          spotify_artist_id: selectedSpotifyArtist?.id || undefined,
          spotify_artwork_url: release?.image_url || undefined,
          notes: notes.trim() || undefined,
          tracks: releaseTracks.map((track) => ({ title: track.title.trim(), version: track.version?.trim() || undefined, isrc: normalizeIsrc(track.isrc), is_explicit: Boolean(track.isExplicit ?? track.is_explicit), is_instrumental: Boolean(track.isInstrumental ?? track.is_instrumental) })),
        });
        if (release?.id === selectedSpotifyRelease?.id) {
          for (const [trackIndex, track] of releaseTracks.entries()) {
            const audioFile = trackAudioFiles[track.key];
            if (audioFile) await releasesAPI.uploadTrackAudio(data.id, trackIndex + 1, audioFile);
          }
          if (release.image_url && spotifyArtworkConfirmed) {
            const artworkResponse = await fetch(release.image_url);
            if (!artworkResponse.ok) throw new Error('Spotify artwork could not be downloaded for this migration.');
            const artworkBlob = await artworkResponse.blob();
            const artworkFile = new File([artworkBlob], `${(release.name || 'spotify-artwork').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.jpg`, { type: artworkBlob.type || 'image/jpeg' });
            await releasesAPI.uploadArtwork(data.id, artworkFile);
          }
        }
        created.push(data);
      }
      const firstCreated = created[0];
      navigate(`/upload?releaseId=${encodeURIComponent(firstCreated.id)}&migration=1`, {
        state: {
          successMessage: `${created.length} migration ${created.length === 1 ? 'draft was' : 'drafts were'} created. Complete each release in your Releases list, including artwork, original masters, artist mapping, credits, licensing, stores, disclosures, and rights certification.`,
        },
      });
    } catch (err) {
      console.error('Failed to create catalog migration:', err);
      setError(err.response?.data?.detail || err.message || 'Could not create the migration draft. Please try again.');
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
              Start with a Spotify match or enter the identifiers manually. TRB creates a normal editable transfer draft; Spotify metadata is only a starting point and is never treated as proof of ownership or a substitute for your original assets.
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
          <section className="rounded-xl border border-[#8b5cf6]/30 bg-gradient-to-br from-[#8b5cf6]/10 via-surface to-surface p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1ed760] text-black">
                <Search className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-[#b9a0ff]">Spotify catalog match</p>
                <h2 className="mt-1 font-unbounded text-lg text-white">{selectedSpotifyArtist ? `Choose a release from ${selectedSpotifyArtist.name}` : 'Find the release you want to transfer'}</h2>
                <p className="mt-1 text-sm leading-6 text-gray-400">{selectedSpotifyArtist ? 'Select the release to import into your editable transfer draft.' : 'Search Spotify for your artist, then choose the release you want to move.'}</p>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9c7cff]" />
              {!selectedSpotifyArtist ? (
                <Input value={spotifyQuery} onChange={(event) => { setSpotifyQuery(event.target.value); setSelectedSpotifyArtist(null); setSpotifyAlbums([]); setSelectedSpotifyRelease(null); }} placeholder="Search for an artist on Spotify" className="h-12 border-[#8b5cf6]/60 bg-black/25 pl-12 text-white placeholder:text-gray-500" aria-label="Search Spotify artists" />
              ) : (
                <Input value={spotifyReleaseQuery} onChange={(event) => setSpotifyReleaseQuery(event.target.value)} placeholder="Search releases..." className="h-12 border-[#8b5cf6]/60 bg-black/25 pl-12 text-white placeholder:text-gray-500" aria-label="Search Spotify releases" />
              )}
              {spotifyLoading && <Loader2 className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-[#b9a0ff]" />}
            </div>

            {spotifyError && <p className="mt-3 text-sm text-amber-200">{spotifyError}</p>}

            {!selectedSpotifyArtist && spotifyArtists.length > 0 && (
              <div className="mt-3 space-y-2">
                {spotifyArtists.map((artist) => (
                  <button type="button" key={artist.id} onClick={() => chooseSpotifyArtist(artist)} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:border-[#8b5cf6]/70 hover:bg-white/5">
                    {artist.image_url ? <img src={artist.image_url} alt="" className="h-12 w-12 rounded-full object-cover" /> : <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10"><Users className="h-5 w-5 text-gray-400" /></div>}
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium text-white">{artist.name}</span><span className="text-xs text-gray-500">Spotify artist{artist.genres?.length ? ` · ${artist.genres[0]}` : ''}</span></span>
                    <span className="text-xs text-gray-500">Artist</span>
                  </button>
                ))}
              </div>
            )}

            {selectedSpotifyArtist && !selectedSpotifyRelease && (
              <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_250px]">
                <div>
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium text-white">Search and select releases</p><p className="mt-1 text-xs text-gray-500">You can select multiple releases at once.</p></div><div className="flex items-center gap-3"><Button type="button" size="sm" onClick={scanEntireArtistCatalog} disabled={catalogScanning || spotifyLoading} className="bg-[#1ed760] text-black hover:bg-[#7eeaa0]"><Search className="mr-2 h-3.5 w-3.5" />{catalogScanning ? 'Scanning catalog…' : 'Scan entire catalog'}</Button><button type="button" onClick={resetSpotifySelection} className="text-xs text-[#b9a0ff] hover:text-white">Change artist</button></div></div>
                  {catalogScan && (
                    <div className="mb-4 rounded-xl border border-[#66a8ff]/25 bg-[#66a8ff]/[0.06] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold text-white">Catalog scan complete</p><p className="mt-1 text-xs text-gray-400">Existing releases are protected from duplicate import. Select any new releases to create editable drafts.</p></div><div className="flex gap-2 text-xs"><span className="rounded-full bg-emerald-400/10 px-2 py-1 text-emerald-200">{catalogScan.newCount} new</span><span className="rounded-full bg-white/10 px-2 py-1 text-gray-300">{catalogScan.existingCount} already in TRB</span></div></div>
                      <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                        {catalogScan.items.map((item) => (
                          <button type="button" key={item.album.id} disabled={item.status === 'existing'} onClick={() => toggleCatalogImport(item.album.id)} className={`flex w-full items-center gap-3 rounded-lg border p-2 text-left ${item.status === 'existing' ? 'cursor-default border-white/5 bg-white/[0.02] opacity-60' : item.selected ? 'border-emerald-400/40 bg-emerald-400/[0.08]' : 'border-white/10 bg-black/20 hover:bg-white/5'}`}>
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-white/5">{item.album.image_url && <img src={item.album.image_url} alt="" className="h-full w-full object-cover" />}</div>
                            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-white">{item.album.name}</span><span className="block truncate text-[11px] text-gray-500">{item.album.album_type} · {item.album.release_date || 'Date unavailable'}</span></span>
                            <span className={`text-[11px] font-medium ${item.status === 'existing' ? 'text-gray-500' : item.selected ? 'text-emerald-300' : 'text-gray-500'}`}>{item.status === 'existing' ? 'Already in TRB' : item.selected ? 'Selected' : 'Skipped'}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="grid max-h-[30rem] gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                    {filteredSpotifyAlbums.map((album) => {
                      const selected = selectedSpotifyAlbums.some((item) => item.id === album.id);
                      return (
                        <button type="button" key={album.id} onClick={() => toggleSpotifyAlbum(album)} className={`group relative overflow-hidden rounded-xl border bg-black/20 text-left transition hover:bg-white/5 ${selected ? 'border-[#8b5cf6] ring-2 ring-[#8b5cf6]/30' : 'border-white/10 hover:border-[#8b5cf6]/70'}`}>
                          {album.image_url ? <img src={album.image_url} alt="" className="aspect-square w-full object-cover" /> : <div className="aspect-square w-full bg-white/5" />}
                          <span className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border-2 ${selected ? 'border-[#8b5cf6] bg-[#8b5cf6] text-white' : 'border-white/80 bg-white text-transparent'}`} aria-hidden="true">✓</span>
                          <span className="block truncate px-3 pt-3 text-sm font-medium text-white">{album.name}</span><span className="block px-3 pb-3 pt-1 text-xs capitalize text-gray-500">{album.album_type} · {album.release_date || 'Release date unavailable'}</span>
                        </button>
                      );
                    })}
                  </div>
                  {!spotifyLoading && !filteredSpotifyAlbums.length && <p className="py-8 text-center text-sm text-gray-500">No Spotify releases found for this artist.</p>}
                </div>
                <aside className="rounded-xl border border-white/10 bg-black/20 p-3 lg:sticky lg:top-4 lg:self-start">
                  <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold text-white">Selected releases</p><span className="rounded-full bg-[#8b5cf6]/20 px-2 py-1 text-xs text-[#d8caff]">{selectedSpotifyAlbums.length}</span></div>
                  <div className="space-y-2">
                    {selectedSpotifyAlbums.map((album) => <div key={album.id} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-2"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-white/5">{album.image_url && <img src={album.image_url} alt="" className="h-full w-full object-cover" />}</div><p className="min-w-0 flex-1 truncate text-xs text-gray-200">{album.name}</p><button type="button" onClick={() => toggleSpotifyAlbum(album)} className="text-xs text-gray-500 hover:text-red-300" aria-label={`Remove ${album.name}`}>×</button></div>)}
                    {!selectedSpotifyAlbums.length && <p className="py-4 text-center text-xs text-gray-500">Nothing selected yet.</p>}
                  </div>
                  <Button type="button" onClick={continueWithSelectedReleases} disabled={!selectedSpotifyAlbums.length || spotifyLoading} className="mt-3 w-full bg-[#8b5cf6] text-white hover:bg-[#7c4dff]"><ArrowRight className="mr-2 h-4 w-4" />Continue</Button>
                </aside>
              </div>
            )}

            {selectedSpotifyRelease && (
              <div className="mt-5 grid gap-5 rounded-xl border border-white/10 bg-black/20 p-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:p-5">
                <div>
                  <div className="aspect-square overflow-hidden rounded-xl border border-white/10 bg-white/5">
                    {selectedSpotifyRelease.image_url && <img src={selectedSpotifyRelease.image_url} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <p className="mt-3 text-xs uppercase tracking-[0.16em] text-[#1ed760]">Selected release</p>
                  <p className="mt-1 truncate font-medium text-white">{selectedSpotifyRelease.name}</p>
                  <p className="truncate text-sm text-gray-400">{(selectedSpotifyRelease.artists || []).map((artist) => artist.name).join(', ')}</p>
                  <button type="button" onClick={() => { setSelectedSpotifyRelease(null); setTransferStep(2); }} className="mt-3 text-xs text-[#b9a0ff] hover:text-white">Back to releases</button>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">Review this release</p>
                      <p className="mt-1 text-xs leading-5 text-gray-500">Spotify supplies the match. Confirm the catalog details and add your original assets before submission.</p>
                    </div>
                    <span className="rounded-full border border-[#1ed760]/30 bg-[#1ed760]/10 px-3 py-1 text-xs text-[#7eeaa0]">Spotify match</span>
                  </div>
                  <div className="mt-4 divide-y divide-white/10 overflow-hidden rounded-xl border border-white/10">
                    {(tracks || []).map((track, index) => (
                      <div key={track.id || track.key || `${track.title}-${index}`} className="flex flex-wrap items-center gap-3 bg-white/[0.02] px-3 py-3 sm:px-4">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#8b5cf6]/20 text-xs text-[#d8caff]">{index + 1}</span>
                        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{track.title}</p><p className="mt-1 text-xs text-gray-500">{track.isrc ? `ISRC ${track.isrc}` : 'ISRC needs confirmation'}{(track.isExplicit ?? track.is_explicit) ? ' · Explicit' : ''}</p></div>
                        {trackAudioFiles[track.key] ? <span className="rounded-md border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[11px] text-emerald-200">{trackAudioFiles[track.key].name}</span> : <span className="rounded-md border border-amber-400/20 bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200">Original audio required</span>}
                        <Button type="button" variant="outline" size="sm" onClick={() => chooseAudioFile(track.key)} className="border-white/10 text-white hover:bg-white/5"><FileAudio className="h-3.5 w-3.5" />{trackAudioFiles[track.key] ? 'Replace audio' : 'Upload audio'}</Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => openTrackEditor(track)} className="border-white/10 text-white hover:bg-white/5"><Pencil className="h-3.5 w-3.5" />Edit</Button>
                      </div>
                    ))}
                  </div>
                  <input ref={audioInputRef} type="file" accept="audio/wav,audio/x-wav,audio/flac,audio/mpeg" className="hidden" onChange={handleAudioFile} />
                  <p className="mt-3 text-xs leading-5 text-gray-500">Artwork and audio are never copied from Spotify. Selected original audio files will be attached when this transfer draft is created; artwork, credits, and any remaining assets continue in the release editor.</p>
                </div>
              </div>
            )}

            {selectedSpotifyRelease && spotifyAlbums.length > 1 && (
              <div className="mt-5 border-t border-white/10 pt-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div><p className="text-sm font-semibold text-white">Other releases from {selectedSpotifyArtist?.name}</p><p className="mt-1 text-xs text-gray-500">Switch releases here without starting the search over.</p></div>
                  <span className="text-xs text-gray-500">{spotifyAlbums.length - 1} more</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {spotifyAlbums.filter((album) => album.id !== selectedSpotifyRelease.id).slice(0, 8).map((album) => (
                    <button type="button" key={album.id} onClick={() => switchSpotifyRelease(album)} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-2 text-left transition hover:border-[#8b5cf6]/70 hover:bg-white/5">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white/5">{album.image_url && <img src={album.image_url} alt="" className="h-full w-full object-cover" />}</div>
                      <span className="min-w-0"><span className="block truncate text-xs font-medium text-white group-hover:text-[#d8caff]">{album.name}</span><span className="mt-1 block truncate text-[11px] capitalize text-gray-500">{album.album_type} · {album.release_date || 'Date unavailable'}</span></span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedSpotifyRelease && (
              <div className="mt-5 rounded-xl border border-[#66a8ff]/20 bg-[#66a8ff]/[0.06] p-4">
                <div className="flex items-start gap-3"><Info className="mt-0.5 h-4 w-4 shrink-0 text-[#66a8ff]" /><div><p className="text-sm font-semibold text-white">Spotify match report</p><p className="mt-1 text-xs leading-5 text-gray-400">Use this as a review aid. It does not replace rights confirmation or the original files.</p></div></div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {spotifyMatchReport.map((item) => <div key={item.label} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2"><div className="flex items-center justify-between gap-2"><span className="text-xs text-gray-400">{item.label}</span><span className={`text-[11px] font-medium ${item.status === 'match' ? 'text-emerald-300' : item.status === 'missing' ? 'text-amber-200' : 'text-amber-300'}`}>{item.status === 'match' ? 'Match' : item.status === 'missing' ? 'Missing' : 'Review'}</span></div><p className="mt-1 truncate text-xs text-white" title={item.value}>{item.value}</p></div>)}
                </div>
              </div>
            )}

            {editingTrackKey && editTrackDraft && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Edit track">
                <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#15151d] shadow-2xl">
                  <div className="flex items-start justify-between border-b border-white/10 p-6"><div><p className="text-xs uppercase tracking-[0.18em] text-[#b9a0ff]">Track editor</p><h3 className="mt-1 font-unbounded text-xl text-white">Edit track</h3><p className="mt-1 text-sm text-gray-400">Review the metadata before the release is submitted.</p></div><button type="button" onClick={() => setEditingTrackKey(null)} className="rounded-full p-2 text-gray-400 hover:bg-white/10 hover:text-white" aria-label="Close track editor"><X className="h-5 w-5" /></button></div>
                  <div className="grid grid-cols-4 border-b border-white/10">{[['information', 'Information'], ['artists', 'Artists'], ['writers', 'Writers'], ['credits', 'Additional Credits']].map(([key, label]) => <button type="button" key={key} onClick={() => setEditTrackTab(key)} className={`border-b-2 px-3 py-4 text-xs font-medium ${editTrackTab === key ? 'border-[#8b5cf6] text-[#b9a0ff]' : 'border-transparent text-gray-400 hover:text-white'}`}>{label}</button>)}</div>
                  <div className="p-6">
                    {editTrackTab === 'information' ? <div className="space-y-4"><label className="block space-y-2"><FieldLabel>Title</FieldLabel><Input value={editTrackDraft.title} onChange={(event) => setEditTrackDraft((current) => ({ ...current, title: event.target.value }))} className="border-white/10 bg-black/20 text-white" /></label><label className="block space-y-2"><FieldLabel>Version</FieldLabel><Input value={editTrackDraft.version} onChange={(event) => setEditTrackDraft((current) => ({ ...current, version: event.target.value }))} placeholder="Radio Edit, Remix..." className="border-white/10 bg-black/20 text-white" /></label><div className="flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm text-gray-300"><Checkbox checked={editTrackDraft.isExplicit} onCheckedChange={(checked) => setEditTrackDraft((current) => ({ ...current, isExplicit: Boolean(checked) }))} />Explicit lyrics</label><label className="flex items-center gap-2 text-sm text-gray-300"><Checkbox checked={editTrackDraft.isInstrumental} onCheckedChange={(checked) => setEditTrackDraft((current) => ({ ...current, isInstrumental: Boolean(checked) }))} />Instrumental</label></div></div> : <div className="rounded-xl border border-white/10 bg-black/20 p-8 text-center"><Users className="mx-auto h-7 w-7 text-[#b9a0ff]" /><p className="mt-3 text-sm text-white">{editTrackTab === 'artists' ? 'Add primary and featured artists in the full release editor.' : editTrackTab === 'writers' ? 'Add songwriter and writer roles in the full release editor.' : 'Add producers and other credits in the full release editor.'}</p><p className="mt-2 text-xs leading-5 text-gray-500">This transfer screen keeps Spotify as a matching reference and does not invent credit information.</p></div>}
                  </div>
                  <div className="flex justify-end gap-3 border-t border-white/10 p-5"><Button type="button" variant="outline" onClick={() => setEditingTrackKey(null)} className="border-white/10 text-white hover:bg-white/5">Cancel</Button><Button type="button" onClick={saveTrackEditor} className="bg-[#8b5cf6] text-white hover:bg-[#7c4dff]">Save changes</Button></div>
                </div>
              </div>
            )}

            {transferStep < 3 && <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-gray-500">Spotify only supplies a starting point. You will confirm rights and upload the original files next.</p><Button type="button" variant="outline" onClick={() => setTransferStep(3)} className="border-white/10 text-white hover:bg-white/5">Enter details manually</Button></div>}
          </section>

          {transferStep === 3 && (
          <>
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
                <span className="block text-xs text-gray-500">This is saved for the QC team as a reference. Spotify links are used for matching only; TRB does not copy audio or artwork from them.</span>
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
            {selectedSpotifyRelease?.image_url && (
              <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] p-4">
                <Checkbox checked={spotifyArtworkConfirmed} onCheckedChange={(checked) => setSpotifyArtworkConfirmed(Boolean(checked))} className="mt-0.5" />
                <span>
                  <span className="flex items-center gap-2 text-sm font-medium text-white">
                    <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                    I own or have permission to use this Spotify artwork. Attach it automatically.
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-emerald-100/70">The selected cover will be downloaded and attached to the migration draft with the artwork you confirmed.</span>
                </span>
              </label>
            )}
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
          </>
          )}
        </form>
      </div>
    </Layout>
  );
}
