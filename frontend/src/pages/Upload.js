import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../components/ui/select';
import { Switch } from '../components/ui/switch';
import { Progress } from '../components/ui/progress';
import { Calendar } from '../components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { 
  Music, ArrowRight, ArrowLeft, Check, Upload as UploadIcon, 
  CalendarIcon, Plus, X, Loader2, Image, FileAudio
} from 'lucide-react';
import { motion } from 'framer-motion';
import { releasesAPI } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { format } from 'date-fns';

const genres = [
  'Pop', 'Hip-Hop/Rap', 'R&B/Soul', 'Rock', 'Electronic', 'Country',
  'Jazz', 'Classical', 'Reggae', 'Latin', 'World', 'Alternative', 'Indie'
];

const languages = [
  'English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian',
  'Japanese', 'Korean', 'Chinese', 'Hindi', 'Arabic', 'Other'
];

const creditRoles = [
  'Composer', 'Lyricist', 'Producer', 'Mixer', 'Mastering Engineer',
  'Vocalist', 'Instrumentalist', 'Arranger', 'Recording Engineer'
];

const steps = [
  { id: 1, name: 'Metadata', description: 'Basic release info' },
  { id: 2, name: 'Artists', description: 'Credits & collaborators' },
  { id: 3, name: 'Codes', description: 'UPC & ISRC' },
  { id: 4, name: 'Assets', description: 'Artwork & audio' },
  { id: 5, name: 'Credits', description: 'Final details' }
];

export default function Upload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [releaseId, setReleaseId] = useState(null);
  
  // Step 1: Metadata
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('English');
  const [releaseDate, setReleaseDate] = useState(null);
  const [releaseTime, setReleaseTime] = useState('00:00');
  
  // Step 2: Artists
  const [primaryArtists, setPrimaryArtists] = useState([user?.artist_name || '']);
  const [featuredArtists, setFeaturedArtists] = useState([]);
  const [producers, setProducers] = useState([]);
  const [remixers, setRemixers] = useState([]);
  const [spotifyUri, setSpotifyUri] = useState('');
  const [appleUri, setAppleUri] = useState('');
  
  // Step 3: Codes
  const [generateCodes, setGenerateCodes] = useState(true);
  const [upc, setUpc] = useState('');
  const [isrc, setIsrc] = useState('');
  
  // Step 4: Assets
  const [artworkFile, setArtworkFile] = useState(null);
  const [artworkPreview, setArtworkPreview] = useState(null);
  const [audioFile, setAudioFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const artworkRef = useRef(null);
  const audioRef = useRef(null);
  
  // Step 5: Credits
  const [credits, setCredits] = useState([]);
  const [songwriterNames, setSongwriterNames] = useState([]);

  const handleArtworkChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setArtworkFile(file);
      const reader = new FileReader();
      reader.onload = (e) => setArtworkPreview(e.target.result);
      reader.readAsDataURL(file);
    }
  };

  const handleAudioChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setAudioFile(file);
    }
  };

  const addArtist = (setter, current) => {
    setter([...current, '']);
  };

  const updateArtist = (setter, current, index, value) => {
    const updated = [...current];
    updated[index] = value;
    setter(updated);
  };

  const removeArtist = (setter, current, index) => {
    setter(current.filter((_, i) => i !== index));
  };

  const addCredit = () => {
    setCredits([...credits, { name: '', role: '' }]);
  };

  const updateCredit = (index, field, value) => {
    const updated = [...credits];
    updated[index][field] = value;
    setCredits(updated);
  };

  const removeCredit = (index) => {
    setCredits(credits.filter((_, i) => i !== index));
  };

  const addSongwriter = () => {
    setSongwriterNames([...songwriterNames, '']);
  };

  const validateStep = () => {
    setError('');
    
    switch (currentStep) {
      case 1:
        if (!title.trim()) return setError('Title is required');
        if (!genre) return setError('Genre is required');
        if (!releaseDate) return setError('Release date is required');
        break;
      case 2:
        if (primaryArtists.filter(a => a.trim()).length === 0) {
          return setError('At least one primary artist is required');
        }
        break;
      case 4:
        if (!artworkFile) return setError('Artwork is required');
        if (!audioFile) return setError('Audio file is required');
        break;
      default:
        break;
    }
    return true;
  };

  const handleNext = async () => {
    if (!validateStep()) return;
    
    if (currentStep === 5) {
      await handleSubmit();
    } else {
      setCurrentStep(currentStep + 1);
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError('');
    
    try {
      // Create release
      const releaseData = {
        title,
        genre,
        language,
        release_date: format(releaseDate, 'yyyy-MM-dd'),
        release_time: releaseTime,
        primary_artists: primaryArtists.filter(a => a.trim()),
        featured_artists: featuredArtists.filter(a => a.trim()),
        producers: producers.filter(a => a.trim()),
        remixers: remixers.filter(a => a.trim()),
        spotify_uri: spotifyUri || null,
        apple_uri: appleUri || null,
        upc: generateCodes ? null : upc,
        isrc: generateCodes ? null : isrc,
        generate_codes: generateCodes,
        credits: credits.filter(c => c.name && c.role),
        songwriter_names: songwriterNames.filter(s => s.trim())
      };

      const { data: release } = await releasesAPI.create(releaseData);
      setReleaseId(release.id);

      // Upload artwork
      setUploadProgress(25);
      await releasesAPI.uploadArtwork(release.id, artworkFile);
      
      // Upload audio
      setUploadProgress(75);
      await releasesAPI.uploadAudio(release.id, audioFile);
      
      setUploadProgress(100);
      
      // Navigate to music page
      setTimeout(() => {
        navigate('/music');
      }, 500);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create release');
    } finally {
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (currentStep) {
      case 1:
        return (
          <div className="space-y-6">
            <div>
              <Label htmlFor="title" className="text-gray-300">Release Title *</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter release title"
                className="mt-1 bg-surface border-white/10 text-white"
                data-testid="upload-title"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <Label className="text-gray-300">Genre *</Label>
                <Select value={genre} onValueChange={setGenre}>
                  <SelectTrigger className="mt-1 bg-surface border-white/10 text-white" data-testid="upload-genre">
                    <SelectValue placeholder="Select genre" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {genres.map((g) => (
                      <SelectItem key={g} value={g} className="text-white hover:bg-white/10">
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-gray-300">Language</Label>
                <Select value={language} onValueChange={setLanguage}>
                  <SelectTrigger className="mt-1 bg-surface border-white/10 text-white" data-testid="upload-language">
                    <SelectValue placeholder="Select language" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {languages.map((l) => (
                      <SelectItem key={l} value={l} className="text-white hover:bg-white/10">
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <Label className="text-gray-300">Release Date *</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-full mt-1 justify-start bg-surface border-white/10 text-white hover:bg-white/5"
                      data-testid="upload-date"
                    >
                      <CalendarIcon className="w-4 h-4 mr-2" />
                      {releaseDate ? format(releaseDate, 'PPP') : 'Pick a date'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 bg-surface border-white/10">
                    <Calendar
                      mode="single"
                      selected={releaseDate}
                      onSelect={setReleaseDate}
                      disabled={(date) => date < new Date()}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <div>
                <Label htmlFor="releaseTime" className="text-gray-300">Release Time (UTC)</Label>
                <Input
                  id="releaseTime"
                  type="time"
                  value={releaseTime}
                  onChange={(e) => setReleaseTime(e.target.value)}
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-time"
                />
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="space-y-6">
            {/* Primary Artists */}
            <div>
              <Label className="text-gray-300">Primary Artist(s) *</Label>
              <div className="space-y-2 mt-2">
                {primaryArtists.map((artist, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={artist}
                      onChange={(e) => updateArtist(setPrimaryArtists, primaryArtists, i, e.target.value)}
                      placeholder="Artist name"
                      className="bg-surface border-white/10 text-white"
                      data-testid={`primary-artist-${i}`}
                    />
                    {primaryArtists.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeArtist(setPrimaryArtists, primaryArtists, i)}
                        className="text-gray-400 hover:text-red-400"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => addArtist(setPrimaryArtists, primaryArtists)}
                  className="text-[#0070f3]"
                >
                  <Plus className="w-4 h-4 mr-1" /> Add Artist
                </Button>
              </div>
            </div>

            {/* Featured Artists */}
            <div>
              <Label className="text-gray-300">Featured Artist(s)</Label>
              <div className="space-y-2 mt-2">
                {featuredArtists.map((artist, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={artist}
                      onChange={(e) => updateArtist(setFeaturedArtists, featuredArtists, i, e.target.value)}
                      placeholder="Featured artist"
                      className="bg-surface border-white/10 text-white"
                      data-testid={`featured-artist-${i}`}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeArtist(setFeaturedArtists, featuredArtists, i)}
                      className="text-gray-400 hover:text-red-400"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => addArtist(setFeaturedArtists, featuredArtists)}
                  className="text-[#0070f3]"
                >
                  <Plus className="w-4 h-4 mr-1" /> Add Featured
                </Button>
              </div>
            </div>

            {/* URIs */}
            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <Label htmlFor="spotifyUri" className="text-gray-300">Spotify Artist URI</Label>
                <Input
                  id="spotifyUri"
                  value={spotifyUri}
                  onChange={(e) => setSpotifyUri(e.target.value)}
                  placeholder="spotify:artist:..."
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-spotify-uri"
                />
              </div>
              <div>
                <Label htmlFor="appleUri" className="text-gray-300">Apple Music ID</Label>
                <Input
                  id="appleUri"
                  value={appleUri}
                  onChange={(e) => setAppleUri(e.target.value)}
                  placeholder="Apple Music Artist ID"
                  className="mt-1 bg-surface border-white/10 text-white"
                  data-testid="upload-apple-uri"
                />
              </div>
            </div>
          </div>
        );

      case 3:
        return (
          <div className="space-y-6">
            <div className="p-6 rounded-lg bg-surface-elevated border border-white/10">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-white">Auto-generate UPC & ISRC</h3>
                  <p className="text-gray-400 text-sm mt-1">
                    We'll generate new codes for your release
                  </p>
                </div>
                <Switch
                  checked={generateCodes}
                  onCheckedChange={setGenerateCodes}
                  data-testid="generate-codes-switch"
                />
              </div>
            </div>

            {!generateCodes && (
              <div className="space-y-4">
                <div>
                  <Label htmlFor="upc" className="text-gray-300">UPC Code</Label>
                  <Input
                    id="upc"
                    value={upc}
                    onChange={(e) => setUpc(e.target.value)}
                    placeholder="Enter existing UPC"
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="upload-upc"
                  />
                </div>
                <div>
                  <Label htmlFor="isrc" className="text-gray-300">ISRC Code</Label>
                  <Input
                    id="isrc"
                    value={isrc}
                    onChange={(e) => setIsrc(e.target.value)}
                    placeholder="Enter existing ISRC"
                    className="mt-1 bg-surface border-white/10 text-white"
                    data-testid="upload-isrc"
                  />
                </div>
                <p className="text-xs text-gray-500">
                  Use your own codes if you're migrating from another distributor
                </p>
              </div>
            )}
          </div>
        );

      case 4:
        return (
          <div className="space-y-6">
            {/* Artwork */}
            <div>
              <Label className="text-gray-300">Album Artwork *</Label>
              <p className="text-xs text-gray-500 mt-1 mb-3">
                3000x3000px JPG recommended
              </p>
              <div 
                onClick={() => artworkRef.current?.click()}
                className={`relative border-2 border-dashed rounded-lg p-8 cursor-pointer transition-colors ${
                  artworkPreview 
                    ? 'border-[#0070f3]/50' 
                    : 'border-white/20 hover:border-white/40'
                }`}
                data-testid="artwork-upload"
              >
                <input
                  ref={artworkRef}
                  type="file"
                  accept="image/jpeg,image/jpg,image/png"
                  onChange={handleArtworkChange}
                  className="hidden"
                />
                {artworkPreview ? (
                  <div className="flex items-center gap-4">
                    <img 
                      src={artworkPreview} 
                      alt="Preview" 
                      className="w-24 h-24 object-cover rounded"
                    />
                    <div>
                      <p className="text-white font-medium">{artworkFile?.name}</p>
                      <p className="text-sm text-gray-400">Click to change</p>
                    </div>
                  </div>
                ) : (
                  <div className="text-center">
                    <Image className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                    <p className="text-gray-300">Click to upload artwork</p>
                    <p className="text-xs text-gray-500 mt-1">JPG or PNG, max 10MB</p>
                  </div>
                )}
              </div>
            </div>

            {/* Audio */}
            <div>
              <Label className="text-gray-300">Audio File *</Label>
              <p className="text-xs text-gray-500 mt-1 mb-3">
                WAV format, 16-bit/44.1kHz or higher
              </p>
              <div 
                onClick={() => audioRef.current?.click()}
                className={`relative border-2 border-dashed rounded-lg p-8 cursor-pointer transition-colors ${
                  audioFile 
                    ? 'border-[#0070f3]/50' 
                    : 'border-white/20 hover:border-white/40'
                }`}
                data-testid="audio-upload"
              >
                <input
                  ref={audioRef}
                  type="file"
                  accept="audio/wav,audio/x-wav,.wav"
                  onChange={handleAudioChange}
                  className="hidden"
                />
                {audioFile ? (
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 bg-[#0070f3]/20 rounded flex items-center justify-center">
                      <FileAudio className="w-8 h-8 text-[#0070f3]" />
                    </div>
                    <div>
                      <p className="text-white font-medium">{audioFile?.name}</p>
                      <p className="text-sm text-gray-400">Click to change</p>
                    </div>
                  </div>
                ) : (
                  <div className="text-center">
                    <FileAudio className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                    <p className="text-gray-300">Click to upload audio</p>
                    <p className="text-xs text-gray-500 mt-1">WAV format only</p>
                  </div>
                )}
              </div>
            </div>

            {uploadProgress > 0 && uploadProgress < 100 && (
              <div>
                <Progress value={uploadProgress} className="h-2" />
                <p className="text-sm text-gray-400 mt-2">Uploading... {uploadProgress}%</p>
              </div>
            )}
          </div>
        );

      case 5:
        return (
          <div className="space-y-6">
            {/* Credits */}
            <div>
              <Label className="text-gray-300">Credits & Roles</Label>
              <div className="space-y-3 mt-2">
                {credits.map((credit, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={credit.name}
                      onChange={(e) => updateCredit(i, 'name', e.target.value)}
                      placeholder="Name"
                      className="bg-surface border-white/10 text-white flex-1"
                      data-testid={`credit-name-${i}`}
                    />
                    <Select 
                      value={credit.role} 
                      onValueChange={(v) => updateCredit(i, 'role', v)}
                    >
                      <SelectTrigger className="w-48 bg-surface border-white/10 text-white">
                        <SelectValue placeholder="Role" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {creditRoles.map((role) => (
                          <SelectItem key={role} value={role} className="text-white">
                            {role}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeCredit(i)}
                      className="text-gray-400 hover:text-red-400"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={addCredit}
                  className="text-[#0070f3]"
                >
                  <Plus className="w-4 h-4 mr-1" /> Add Credit
                </Button>
              </div>
            </div>

            {/* Songwriter Names */}
            <div>
              <Label className="text-gray-300">Songwriter Legal Names</Label>
              <p className="text-xs text-gray-500 mt-1 mb-2">
                Full legal names for publishing registration
              </p>
              <div className="space-y-2">
                {songwriterNames.map((name, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={name}
                      onChange={(e) => {
                        const updated = [...songwriterNames];
                        updated[i] = e.target.value;
                        setSongwriterNames(updated);
                      }}
                      placeholder="Legal name"
                      className="bg-surface border-white/10 text-white"
                      data-testid={`songwriter-${i}`}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setSongwriterNames(songwriterNames.filter((_, idx) => idx !== i))}
                      className="text-gray-400 hover:text-red-400"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={addSongwriter}
                  className="text-[#0070f3]"
                >
                  <Plus className="w-4 h-4 mr-1" /> Add Songwriter
                </Button>
              </div>
            </div>

            {/* Branding Preview */}
            <div className="p-6 rounded-lg bg-surface-elevated border border-white/10">
              <h3 className="font-semibold text-white mb-4">Branding Preview</h3>
              <div className="space-y-2 text-sm">
                <p className="text-gray-400">
                  P-Line: <span className="text-white font-mono">℗ 2026 {user?.label_name || user?.artist_name}</span>
                </p>
                <p className="text-gray-400">
                  C-Line: <span className="text-white font-mono">© 2026 {user?.label_name || user?.artist_name}</span>
                </p>
                <p className="text-gray-400 mt-4 text-xs">
                  Your releases will show "Provided to YouTube by {user?.label_name || user?.artist_name}"
                </p>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="upload-title">
            New Release
          </h1>
          <p className="text-gray-400 mt-1">
            Distribute your music to 150+ platforms
          </p>
        </div>

        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            {steps.map((step, i) => (
              <div key={step.id} className="flex items-center">
                <div className="flex flex-col items-center">
                  <div 
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm ${
                      currentStep > step.id
                        ? 'bg-[#0070f3] text-white'
                        : currentStep === step.id
                        ? 'bg-[#0070f3]/20 text-[#0070f3] border-2 border-[#0070f3]'
                        : 'bg-white/10 text-gray-400'
                    }`}
                    data-testid={`step-${step.id}`}
                  >
                    {currentStep > step.id ? <Check className="w-5 h-5" /> : step.id}
                  </div>
                  <span className="text-xs text-gray-400 mt-2 hidden sm:block">{step.name}</span>
                </div>
                {i < steps.length - 1 && (
                  <div 
                    className={`h-0.5 w-12 sm:w-20 mx-2 ${
                      currentStep > step.id ? 'bg-[#0070f3]' : 'bg-white/10'
                    }`}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Form */}
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
          className="p-6 sm:p-8 rounded-lg bg-surface border border-white/10"
        >
          <div className="mb-6">
            <h2 className="font-unbounded text-xl font-semibold text-white">
              {steps[currentStep - 1].name}
            </h2>
            <p className="text-gray-400 text-sm">{steps[currentStep - 1].description}</p>
          </div>

          {error && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm mb-6" data-testid="upload-error">
              {error}
            </div>
          )}

          {renderStep()}

          {/* Navigation */}
          <div className="flex justify-between mt-8 pt-6 border-t border-white/10">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCurrentStep(currentStep - 1)}
              disabled={currentStep === 1 || loading}
              className="text-gray-400 hover:text-white"
              data-testid="upload-back"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
            <Button
              type="button"
              onClick={handleNext}
              disabled={loading}
              className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
              data-testid="upload-next"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {currentStep === 5 ? 'Creating...' : 'Processing...'}
                </>
              ) : currentStep === 5 ? (
                <>
                  Create Release
                  <Check className="w-4 h-4 ml-2" />
                </>
              ) : (
                <>
                  Next
                  <ArrowRight className="w-4 h-4 ml-2" />
                </>
              )}
            </Button>
          </div>
        </motion.div>
      </div>
    </Layout>
  );
}
