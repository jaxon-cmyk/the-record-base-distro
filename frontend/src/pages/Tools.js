import { useState, useEffect } from 'react';
import { Layout } from '../components/Layout';
import { toolsAPI, releasesAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../components/ui/select';
import { 
  Wrench, FileSearch, Archive, Loader2, 
  ExternalLink, Music, Download, Youtube, CheckCircle2, Sparkles
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';

export default function Tools() {
  const [activeTab, setActiveTab] = useState('special-access');
  const [releases, setReleases] = useState([]);
  const [vault, setVault] = useState([]);
  const [loading, setLoading] = useState(false);
  
  // YouTube OAC State
  const [ytRelease, setYtRelease] = useState('');
  const [ytChannelId, setYtChannelId] = useState('');
  const [ytTopicLink, setYtTopicLink] = useState('');
  const [ytSubmitting, setYtSubmitting] = useState(false);
  const [ytSuccess, setYtSuccess] = useState(false);
  
  // Spotify State
  const [spotifyRelease, setSpotifyRelease] = useState('');
  const [spotifyUri, setSpotifyUri] = useState('');
  const [spotifySubmitting, setSpotifySubmitting] = useState(false);
  const [spotifySuccess, setSpotifySuccess] = useState(false);
  
  // Fixer State
  const [fixerRelease, setFixerRelease] = useState('');
  const [fixerType, setFixerType] = useState('');

  useEffect(() => {
    loadReleases();
    loadVault();
  }, []);

  const loadReleases = async () => {
    try {
      const { data } = await releasesAPI.getAll('approved', true);
      setReleases(data);
    } catch (err) {
      console.error('Failed to load releases:', err);
    }
  };

  const loadVault = async () => {
    setLoading(true);
    try {
      const { data } = await toolsAPI.getVault();
      setVault(data);
    } catch (err) {
      console.error('Failed to load vault:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleYoutubeOacSubmit = async () => {
    if (!ytRelease || !ytChannelId) return;
    
    setYtSubmitting(true);
    try {
      await toolsAPI.youtubeOacRequest(ytChannelId, ytTopicLink, ytRelease);
      setYtSuccess(true);
      setYtChannelId('');
      setYtTopicLink('');
      setYtRelease('');
      setTimeout(() => setYtSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to submit YouTube OAC request:', err);
    } finally {
      setYtSubmitting(false);
    }
  };

  const handleSpotifySubmit = async () => {
    if (!spotifyRelease || !spotifyUri) return;
    
    setSpotifySubmitting(true);
    try {
      await toolsAPI.spotifyVerificationRequest(spotifyUri, spotifyRelease);
      setSpotifySuccess(true);
      setSpotifyUri('');
      setSpotifyRelease('');
      setTimeout(() => setSpotifySuccess(false), 3000);
    } catch (err) {
      console.error('Failed to submit Spotify request:', err);
    } finally {
      setSpotifySubmitting(false);
    }
  };

  const openSpotifyForArtists = () => {
    window.open('https://artists.spotify.com/', '_blank');
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="tools-title">
            Tools
          </h1>
          <p className="text-gray-400 mt-1">
            Advanced features for managing your releases
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="bg-surface border border-white/10 p-1">
            <TabsTrigger 
              value="special-access" 
              className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400"
              data-testid="tab-special-access"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              Special Access
            </TabsTrigger>
            <TabsTrigger 
              value="fixer" 
              className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400"
              data-testid="tab-fixer"
            >
              <FileSearch className="w-4 h-4 mr-2" />
              Fixer Tool
            </TabsTrigger>
            <TabsTrigger 
              value="vault" 
              className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400"
              data-testid="tab-vault"
            >
              <Archive className="w-4 h-4 mr-2" />
              The Vault
            </TabsTrigger>
          </TabsList>

          {/* Special Access Tab - YouTube OAC + Spotify */}
          <TabsContent value="special-access">
            <div className="grid lg:grid-cols-2 gap-6">
              {/* YouTube OAC */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-lg bg-surface border border-white/10 p-6"
              >
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-12 h-12 rounded-lg bg-red-500/20 flex items-center justify-center">
                    <Youtube className="w-6 h-6 text-red-500" />
                  </div>
                  <div>
                    <h2 className="font-unbounded font-semibold text-white">Request YouTube OAC</h2>
                  </div>
                </div>
                <p className="text-sm text-gray-400 mb-6 flex items-center gap-2">
                  <Music className="w-4 h-4 text-gray-500" />
                  Transform your YouTube channel into an Official Artist Channel (Music Note icon)
                </p>

                {ytSuccess && (
                  <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 text-sm mb-6 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    YouTube OAC request submitted successfully!
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Select Release</Label>
                    <Select value={ytRelease} onValueChange={setYtRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="yt-release">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releases.map((r) => (
                          <SelectItem key={r.id} value={r.id} className="text-white">
                            {r.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-gray-300">YouTube Channel ID</Label>
                    <Input
                      value={ytChannelId}
                      onChange={(e) => setYtChannelId(e.target.value)}
                      placeholder="UC..."
                      className="mt-1 bg-surface-elevated border-white/10 text-white font-mono text-sm"
                      data-testid="yt-channel-id"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Found in your YouTube channel URL (starts with UC)
                    </p>
                  </div>

                  <div>
                    <Label className="text-gray-300">Topic Channel Link</Label>
                    <Input
                      value={ytTopicLink}
                      onChange={(e) => setYtTopicLink(e.target.value)}
                      placeholder="https://www.youtube.com/channel/..."
                      className="mt-1 bg-surface-elevated border-white/10 text-white text-sm"
                      data-testid="yt-topic-link"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Your auto-generated artist topic channel (optional)
                    </p>
                  </div>

                  <Button
                    onClick={handleYoutubeOacSubmit}
                    disabled={!ytRelease || !ytChannelId || ytSubmitting}
                    className="w-full bg-red-500 hover:bg-red-600 text-white"
                    data-testid="yt-oac-submit"
                  >
                    {ytSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <Youtube className="w-4 h-4 mr-2" />
                        Request OAC
                      </>
                    )}
                  </Button>
                </div>
              </motion.div>

              {/* Spotify for Artists */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="rounded-lg bg-surface border border-white/10 p-6"
              >
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-12 h-12 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                    <svg className="w-6 h-6 text-emerald-400" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
                    </svg>
                  </div>
                  <div>
                    <h2 className="font-unbounded font-semibold text-white">Spotify for Artists</h2>
                  </div>
                </div>
                <p className="text-sm text-gray-400 mb-6 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0070f3]" />
                  Claim your profile and get the blue checkmark
                </p>

                {spotifySuccess && (
                  <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 text-sm mb-6 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Spotify verification request submitted!
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Select Release</Label>
                    <Select value={spotifyRelease} onValueChange={setSpotifyRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="spotify-release">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releases.map((r) => (
                          <SelectItem key={r.id} value={r.id} className="text-white">
                            {r.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-gray-300">Spotify Artist URI</Label>
                    <Input
                      value={spotifyUri}
                      onChange={(e) => setSpotifyUri(e.target.value)}
                      placeholder="spotify:artist:..."
                      className="mt-1 bg-surface-elevated border-white/10 text-white font-mono text-sm"
                      data-testid="spotify-uri"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Copy from your Spotify artist profile → Share → Copy Spotify URI
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <Button
                      onClick={handleSpotifySubmit}
                      disabled={!spotifyRelease || !spotifyUri || spotifySubmitting}
                      className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white"
                      data-testid="spotify-submit"
                    >
                      {spotifySubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        'Submit Request'
                      )}
                    </Button>
                    <Button
                      onClick={openSpotifyForArtists}
                      variant="outline"
                      className="border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/10"
                      data-testid="spotify-claim-btn"
                    >
                      Claim Profile
                      <ExternalLink className="w-4 h-4 ml-2" />
                    </Button>
                  </div>
                </div>
              </motion.div>
            </div>
          </TabsContent>

          {/* Fixer Tool */}
          <TabsContent value="fixer">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-lg bg-surface border border-white/10 p-6"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-amber-500/20 flex items-center justify-center">
                  <FileSearch className="w-6 h-6 text-amber-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Fixer Tool</h2>
                  <p className="text-sm text-gray-400">Request corrections for live releases</p>
                </div>
              </div>

              <div className="space-y-4 max-w-md">
                <div>
                  <Label className="text-gray-300">Select Release</Label>
                  <Select value={fixerRelease} onValueChange={setFixerRelease}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="fixer-release">
                      <SelectValue placeholder="Choose a release" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {releases.map((r) => (
                        <SelectItem key={r.id} value={r.id} className="text-white">
                          {r.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-gray-300">Fix Type</Label>
                  <Select value={fixerType} onValueChange={setFixerType}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="fixer-type">
                      <SelectValue placeholder="What needs fixing?" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      <SelectItem value="metadata" className="text-white">Metadata Correction</SelectItem>
                      <SelectItem value="artwork" className="text-white">Artwork Update</SelectItem>
                      <SelectItem value="audio" className="text-white">Audio Replacement</SelectItem>
                      <SelectItem value="takedown" className="text-white">Takedown Request</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Button
                  disabled={!fixerRelease || !fixerType}
                  className="bg-amber-500 hover:bg-amber-600 text-white"
                  data-testid="fixer-submit"
                >
                  <Wrench className="w-4 h-4 mr-2" />
                  Submit Fix Request
                </Button>

                <p className="text-xs text-gray-500">
                  Note: Corrections may take 24-48 hours to reflect on all platforms.
                </p>
              </div>
            </motion.div>
          </TabsContent>

          {/* The Vault */}
          <TabsContent value="vault">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-lg bg-surface border border-white/10 p-6"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Archive className="w-6 h-6 text-purple-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">The Vault</h2>
                  <p className="text-sm text-gray-400">Download your original WAV files and artwork</p>
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
                </div>
              ) : vault.length === 0 ? (
                <div className="text-center py-12">
                  <Archive className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                  <p className="text-gray-400">No approved releases in your vault yet</p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {vault.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-lg bg-surface-elevated border border-white/5"
                      data-testid={`vault-item-${item.id}`}
                    >
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-12 h-12 rounded bg-gradient-to-br from-[#0070f3]/30 to-purple-500/30 flex items-center justify-center">
                          <Music className="w-6 h-6 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-white truncate">{item.title}</p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 border-white/10 text-gray-300 hover:text-white"
                          disabled={!item.audio_path}
                        >
                          <Download className="w-3 h-3 mr-1" />
                          WAV
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 border-white/10 text-gray-300 hover:text-white"
                          disabled={!item.artwork_path}
                        >
                          <Download className="w-3 h-3 mr-1" />
                          Art
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </TabsContent>
        </Tabs>
      </div>
    </Layout>
  );
}
