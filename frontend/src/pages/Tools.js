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
  Wrench, Radio, FileSearch, Archive, Loader2, 
  ExternalLink, Music, Download
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';

export default function Tools() {
  const [activeTab, setActiveTab] = useState('oac');
  const [releases, setReleases] = useState([]);
  const [vault, setVault] = useState([]);
  const [loading, setLoading] = useState(false);
  
  // OAC State
  const [selectedRelease, setSelectedRelease] = useState('');
  const [spotifyUri, setSpotifyUri] = useState('');
  const [oacSubmitting, setOacSubmitting] = useState(false);
  const [oacSuccess, setOacSuccess] = useState(false);
  
  // Fixer State
  const [fixerRelease, setFixerRelease] = useState('');
  const [fixerType, setFixerType] = useState('');

  useEffect(() => {
    loadReleases();
    loadVault();
  }, []);

  const loadReleases = async () => {
    try {
      const { data } = await releasesAPI.getAll('approved');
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

  const handleOacSubmit = async () => {
    if (!selectedRelease || !spotifyUri) return;
    
    setOacSubmitting(true);
    try {
      await toolsAPI.oacRequest(spotifyUri, selectedRelease);
      setOacSuccess(true);
      setSpotifyUri('');
      setSelectedRelease('');
      setTimeout(() => setOacSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to submit OAC request:', err);
    } finally {
      setOacSubmitting(false);
    }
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
              value="oac" 
              className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400"
              data-testid="tab-oac"
            >
              <Radio className="w-4 h-4 mr-2" />
              OAC Request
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

          {/* OAC Request */}
          <TabsContent value="oac">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-lg bg-surface border border-white/10 p-6"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
                  <Radio className="w-6 h-6 text-[#0070f3]" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">OAC Request</h2>
                  <p className="text-sm text-gray-400">Request Spotify for Artists access</p>
                </div>
              </div>

              {oacSuccess && (
                <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 text-sm mb-6">
                  OAC request submitted successfully!
                </div>
              )}

              <div className="space-y-4 max-w-md">
                <div>
                  <Label className="text-gray-300">Select Release</Label>
                  <Select value={selectedRelease} onValueChange={setSelectedRelease}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="oac-release">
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
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                    data-testid="oac-uri"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Find this in your Spotify profile URL
                  </p>
                </div>

                <Button
                  onClick={handleOacSubmit}
                  disabled={!selectedRelease || !spotifyUri || oacSubmitting}
                  className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  data-testid="oac-submit"
                >
                  {oacSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      Submit Request
                      <ExternalLink className="w-4 h-4 ml-2" />
                    </>
                  )}
                </Button>
              </div>
            </motion.div>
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
