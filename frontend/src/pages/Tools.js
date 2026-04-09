import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import { toolsAPI, releasesAPI } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import {
  Archive, Captions, CheckCircle2, Copy, ExternalLink, FileSearch, Loader2,
  Music, Sparkles, Wrench, Youtube
} from 'lucide-react';

const specialAccessOptions = [
  { value: 'youtube_oac', label: 'YouTube OAC' },
  { value: 'spotify_verification', label: 'Spotify Verification' },
  { value: 'content_id', label: 'Content ID' },
  { value: 'spotify_promo', label: 'Spotify Free Campaign' },
  { value: 'playlist_pitch', label: 'Spotify Playlist Prioritizing' },
];

const fixerPlatforms = ['spotify', 'apple_music', 'youtube_music', 'amazon_music', 'deezer', 'tidal', 'other'];
const fixerIssueTypes = ['remove_from_platform', 'metadata_issue', 'artwork_issue', 'audio_issue', 'other'];

const buildPromoCopy = (release) => {
  if (!release) return null;
  const artistText = release.primary_artists?.join(', ') || 'This artist';
  return {
    headline: `Stream ${release.title} by ${artistText}`,
    shortCaption: `${artistText} just dropped ${release.title}. Tap in and pre-save or stream it here.`,
    cta: `Open ${release.title}`,
    playlistPitch: `${artistText} is pushing ${release.title} with a clear story, genre identity, and campaign angle ready for playlist pitching.`,
  };
};

export default function Tools() {
  const { user } = useAuth();
  const isViewer = user?.role === 'viewer';
  const [activeTab, setActiveTab] = useState('special-access');
  const [releases, setReleases] = useState([]);
  const [vault, setVault] = useState([]);
  const [lyricsSubmissions, setLyricsSubmissions] = useState([]);
  const [loadingVault, setLoadingVault] = useState(false);

  const [requestType, setRequestType] = useState('youtube_oac');
  const [specialRelease, setSpecialRelease] = useState('');
  const [specialDetails, setSpecialDetails] = useState('');
  const [ytChannelId, setYtChannelId] = useState('');
  const [ytTopicLink, setYtTopicLink] = useState('');
  const [spotifyUri, setSpotifyUri] = useState('');
  const [specialSubmitting, setSpecialSubmitting] = useState(false);
  const [specialSuccess, setSpecialSuccess] = useState('');

  const [fixerRelease, setFixerRelease] = useState('');
  const [fixerPlatform, setFixerPlatform] = useState('');
  const [fixerType, setFixerType] = useState('');
  const [fixerDetails, setFixerDetails] = useState('');
  const [fixerSubmitting, setFixerSubmitting] = useState(false);
  const [fixerSuccess, setFixerSuccess] = useState('');

  const [lyricsRelease, setLyricsRelease] = useState('');
  const [lyricsTrackNumber, setLyricsTrackNumber] = useState('release');
  const [lyricsText, setLyricsText] = useState('');
  const [lyricsSubmitting, setLyricsSubmitting] = useState(false);
  const [lyricsSuccess, setLyricsSuccess] = useState('');

  const [promoRelease, setPromoRelease] = useState('');
  const [copiedValue, setCopiedValue] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [{ data: releaseData }, { data: lyricData }] = await Promise.all([
          releasesAPI.getAll(undefined, true),
          toolsAPI.getLyrics(),
        ]);
        setReleases(Array.isArray(releaseData) ? releaseData : []);
        setLyricsSubmissions(Array.isArray(lyricData) ? lyricData : []);
      } catch (err) {
        console.error('Failed to load tools data:', err);
      }
    };

    load();
  }, []);

  useEffect(() => {
    const loadVault = async () => {
      if (activeTab !== 'vault') return;
      setLoadingVault(true);
      try {
        const { data } = await toolsAPI.getVault();
        setVault(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load vault:', err);
      } finally {
        setLoadingVault(false);
      }
    };

    loadVault();
  }, [activeTab]);

  const releaseOptions = useMemo(() => releases.filter((release) => release.status !== 'deleted'), [releases]);
  const selectedPromoRelease = useMemo(
    () => releaseOptions.find((release) => release.id === promoRelease) || null,
    [promoRelease, releaseOptions],
  );
  const promoCopy = useMemo(() => buildPromoCopy(selectedPromoRelease), [selectedPromoRelease]);
  const lyricsReleaseRecord = useMemo(
    () => releaseOptions.find((release) => release.id === lyricsRelease) || null,
    [lyricsRelease, releaseOptions],
  );

  const copyToClipboard = async (value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedValue(value);
      window.setTimeout(() => setCopiedValue(''), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const resetSpecialState = () => {
    setSpecialRelease('');
    setSpecialDetails('');
    setYtChannelId('');
    setYtTopicLink('');
    setSpotifyUri('');
  };

  const handleSpecialAccessSubmit = async () => {
    if (!specialRelease) return;
    setSpecialSubmitting(true);
    setSpecialSuccess('');
    try {
      if (requestType === 'youtube_oac') {
        await toolsAPI.youtubeOacRequest(ytChannelId, ytTopicLink, specialRelease);
      } else if (requestType === 'spotify_verification') {
        await toolsAPI.spotifyVerificationRequest(spotifyUri, specialRelease);
      } else {
        await toolsAPI.createSpecialAccessRequest({
          request_type: requestType,
          release_id: specialRelease,
          details: specialDetails,
        });
      }
      setSpecialSuccess('Request submitted successfully.');
      resetSpecialState();
    } catch (err) {
      console.error('Failed to submit request:', err);
    } finally {
      setSpecialSubmitting(false);
    }
  };

  const handleFixerSubmit = async () => {
    if (!fixerRelease || !fixerPlatform || !fixerType || !fixerDetails.trim()) return;
    setFixerSubmitting(true);
    setFixerSuccess('');
    try {
      await toolsAPI.fixerRequest({
        release_id: fixerRelease,
        platform: fixerPlatform,
        issue_type: fixerType,
        details: fixerDetails.trim(),
      });
      setFixerSuccess('Fixer request submitted.');
      setFixerRelease('');
      setFixerPlatform('');
      setFixerType('');
      setFixerDetails('');
    } catch (err) {
      console.error('Failed to submit fixer request:', err);
    } finally {
      setFixerSubmitting(false);
    }
  };

  const handleLyricsSubmit = async () => {
    if (!lyricsRelease || !lyricsText.trim()) return;
    setLyricsSubmitting(true);
    setLyricsSuccess('');
    try {
      await toolsAPI.submitLyrics({
        release_id: lyricsRelease,
        track_number: lyricsTrackNumber === 'release' ? null : Number(lyricsTrackNumber),
        lyrics: lyricsText.trim(),
      });
      const { data } = await toolsAPI.getLyrics();
      setLyricsSubmissions(Array.isArray(data) ? data : []);
      setLyricsSuccess('Lyrics submitted for admin review.');
      setLyricsText('');
      setLyricsTrackNumber('release');
    } catch (err) {
      console.error('Failed to submit lyrics:', err);
    } finally {
      setLyricsSubmitting(false);
    }
  };

  if (isViewer) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="max-w-lg mx-auto rounded-xl border border-white/10 bg-surface p-8 text-center">
            <h1 className="font-unbounded text-2xl text-white mb-3">Read-Only Access</h1>
            <p className="text-gray-400">
              Viewer accounts cannot use tools, special requests, lyrics submissions, or the vault.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="tools-title">
            Tools
          </h1>
          <p className="text-gray-400 mt-1">
            Manage fixes, promo links, lyrics, campaigns, and special access requests.
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="bg-surface border border-white/10 p-1 flex flex-wrap h-auto">
            <TabsTrigger value="special-access" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Sparkles className="w-4 h-4 mr-2" />
              Special Access
            </TabsTrigger>
            <TabsTrigger value="promo" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Music className="w-4 h-4 mr-2" />
              Promo Links
            </TabsTrigger>
            <TabsTrigger value="fixer" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <FileSearch className="w-4 h-4 mr-2" />
              Fixer Tool
            </TabsTrigger>
            <TabsTrigger value="lyrics" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Captions className="w-4 h-4 mr-2" />
              Lyrics
            </TabsTrigger>
            <TabsTrigger value="vault" className="data-[state=active]:bg-[#0070f3] data-[state=active]:text-white text-gray-400">
              <Archive className="w-4 h-4 mr-2" />
              The Vault
            </TabsTrigger>
          </TabsList>

          <TabsContent value="special-access">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
                  <Sparkles className="w-6 h-6 text-[#66a8ff]" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Extra Perks And Spotify Support</h2>
                  <p className="text-sm text-gray-400">Request OAC, content ID, Spotify promo help, or playlist prioritizing support.</p>
                </div>
              </div>

              {specialSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {specialSuccess}
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Request Type</Label>
                    <Select value={requestType} onValueChange={setRequestType}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose request type" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {specialAccessOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value} className="text-white">{option.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Select Release</Label>
                    <Select value={specialRelease} onValueChange={setSpecialRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {requestType === 'youtube_oac' && (
                    <>
                      <div>
                        <Label className="text-gray-300">YouTube Channel ID</Label>
                        <Input value={ytChannelId} onChange={(event) => setYtChannelId(event.target.value)} placeholder="UC..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                      </div>
                      <div>
                        <Label className="text-gray-300">Topic Channel Link</Label>
                        <Input value={ytTopicLink} onChange={(event) => setYtTopicLink(event.target.value)} placeholder="https://youtube.com/..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                      </div>
                    </>
                  )}

                  {requestType === 'spotify_verification' && (
                    <div>
                      <Label className="text-gray-300">Spotify Artist URI</Label>
                      <Input value={spotifyUri} onChange={(event) => setSpotifyUri(event.target.value)} placeholder="spotify:artist:..." className="mt-1 bg-surface-elevated border-white/10 text-white" />
                    </div>
                  )}

                  {!['youtube_oac', 'spotify_verification'].includes(requestType) && (
                    <div>
                      <Label className="text-gray-300">Request Details</Label>
                      <Textarea value={specialDetails} onChange={(event) => setSpecialDetails(event.target.value)} placeholder="Tell us what you need for this release." className="mt-1 min-h-32 bg-surface-elevated border-white/10 text-white" />
                    </div>
                  )}

                  <Button
                    onClick={handleSpecialAccessSubmit}
                    disabled={
                      specialSubmitting ||
                      !specialRelease ||
                      (requestType === 'youtube_oac' && !ytChannelId.trim()) ||
                      (requestType === 'spotify_verification' && !spotifyUri.trim()) ||
                      (!['youtube_oac', 'spotify_verification'].includes(requestType) && !specialDetails.trim())
                    }
                    className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                  >
                    {specialSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                    Submit Request
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <h3 className="font-unbounded text-lg text-white mb-3">Included Here</h3>
                  <div className="space-y-3 text-sm text-gray-300">
                    <p>YouTube OAC requests for official artist channels.</p>
                    <p>Spotify verification support for artist profile claims.</p>
                    <p>Content ID enrollment requests and release notes.</p>
                    <p>Spotify free campaign requests that pair with your promo link page.</p>
                    <p>Playlist prioritizing and editorial-style pitch prep support.</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </TabsContent>

          <TabsContent value="promo">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                  <Music className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Promo Hyperlinks And Free Spotify Campaign</h2>
                  <p className="text-sm text-gray-400">Generate share-ready links, copy, and multi-platform pre-save destinations.</p>
                </div>
              </div>

              <div className="max-w-xl">
                <Label className="text-gray-300">Choose Release</Label>
                <Select value={promoRelease} onValueChange={setPromoRelease}>
                  <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                    <SelectValue placeholder="Choose a release" />
                  </SelectTrigger>
                  <SelectContent className="bg-surface border-white/10">
                    {releaseOptions.map((release) => (
                      <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedPromoRelease && (
                <div className="grid lg:grid-cols-2 gap-6 mt-6">
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Share Links</p>
                      <div className="space-y-3">
                        {[
                          ['Smart Link', selectedPromoRelease.smart_link_url],
                          ['Pre-save Link', selectedPromoRelease.pre_save_url],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-lg border border-white/10 bg-surface px-3 py-3">
                            <p className="text-xs text-gray-500 mb-1">{label}</p>
                            <p className="text-sm text-white break-all">{value}</p>
                            <div className="flex gap-2 mt-3">
                              <Button type="button" size="sm" variant="outline" className="border-white/10 text-white hover:bg-white/5" onClick={() => copyToClipboard(value)}>
                                <Copy className="w-3 h-3 mr-2" />
                                {copiedValue === value ? 'Copied' : 'Copy'}
                              </Button>
                              <a href={value} target="_blank" rel="noreferrer">
                                <Button type="button" size="sm" variant="ghost" className="text-[#66a8ff] hover:bg-[#0070f3]/10">
                                  <ExternalLink className="w-3 h-3 mr-2" />
                                  Open
                                </Button>
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Multi-Platform Pre-Save / Listen Links</p>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {Object.entries(selectedPromoRelease.platform_links || {}).map(([platform, value]) => (
                          <a
                            key={platform}
                            href={value}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-white/10 bg-surface px-3 py-3 text-sm text-gray-200 hover:border-[#0070f3]/40 hover:text-white"
                          >
                            {platform.replace(/_/g, ' ')}
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5 space-y-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Free Campaign Copy</p>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">Headline</p>
                      <p className="text-white">{promoCopy?.headline}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">Short Caption</p>
                      <p className="text-white">{promoCopy?.shortCaption}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">CTA</p>
                      <p className="text-white">{promoCopy?.cta}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                      <p className="text-xs text-gray-500">Playlist Prioritizing Angle</p>
                      <p className="text-white">{promoCopy?.playlistPitch}</p>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </TabsContent>

          <TabsContent value="fixer">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-amber-500/20 flex items-center justify-center">
                  <Wrench className="w-6 h-6 text-amber-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Fixer Tool</h2>
                  <p className="text-sm text-gray-400">Use this only for one-platform fixes. General metadata changes should use Edit Release.</p>
                </div>
              </div>

              {fixerSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {fixerSuccess}
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Release</Label>
                    <Select value={fixerRelease} onValueChange={setFixerRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Platform</Label>
                    <Select value={fixerPlatform} onValueChange={setFixerPlatform}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a platform" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {fixerPlatforms.map((platform) => (
                          <SelectItem key={platform} value={platform} className="text-white">{platform.replace(/_/g, ' ')}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Issue Type</Label>
                    <Select value={fixerType} onValueChange={setFixerType}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="What needs fixing?" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {fixerIssueTypes.map((issue) => (
                          <SelectItem key={issue} value={issue} className="text-white">{issue.replace(/_/g, ' ')}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Details</Label>
                    <Textarea value={fixerDetails} onChange={(event) => setFixerDetails(event.target.value)} placeholder="Tell us exactly what should change on that specific platform." className="mt-1 min-h-32 bg-surface-elevated border-white/10 text-white" />
                  </div>
                  <Button onClick={handleFixerSubmit} disabled={fixerSubmitting || !fixerRelease || !fixerPlatform || !fixerType || !fixerDetails.trim()} className="bg-amber-500 hover:bg-amber-600 text-white">
                    {fixerSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Wrench className="w-4 h-4 mr-2" />}
                    Submit Fix Request
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">When To Use This</p>
                  <div className="space-y-3 text-sm text-gray-300">
                    <p>Remove a release from one platform only.</p>
                    <p>Fix store-specific metadata issues that do not affect every DSP.</p>
                    <p>Request an artwork or audio correction on a single service.</p>
                    <p>For normal release edits, use the new Edit button in Music.</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </TabsContent>

          <TabsContent value="lyrics">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Captions className="w-6 h-6 text-purple-300" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">Lyrics Submission</h2>
                  <p className="text-sm text-gray-400">Submit release or track lyrics for admin approval.</p>
                </div>
              </div>

              {lyricsSuccess && (
                <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                  {lyricsSuccess}
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <Label className="text-gray-300">Release</Label>
                    <Select value={lyricsRelease} onValueChange={setLyricsRelease}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose a release" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {releaseOptions.map((release) => (
                          <SelectItem key={release.id} value={release.id} className="text-white">{release.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Track</Label>
                    <Select value={lyricsTrackNumber} onValueChange={setLyricsTrackNumber}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                        <SelectValue placeholder="Choose track" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        <SelectItem value="release" className="text-white">Release-level lyrics</SelectItem>
                        {(lyricsReleaseRecord?.tracks || []).map((track) => (
                          <SelectItem key={track.track_number} value={String(track.track_number)} className="text-white">
                            Track {track.track_number}: {track.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-gray-300">Lyrics</Label>
                    <Textarea value={lyricsText} onChange={(event) => setLyricsText(event.target.value)} placeholder="Paste the final lyrics here." className="mt-1 min-h-48 bg-surface-elevated border-white/10 text-white" />
                  </div>
                  <Button onClick={handleLyricsSubmit} disabled={lyricsSubmitting || !lyricsRelease || !lyricsText.trim()} className="bg-purple-500 hover:bg-purple-600 text-white">
                    {lyricsSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Captions className="w-4 h-4 mr-2" />}
                    Submit Lyrics
                  </Button>
                </div>

                <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-3">Recent Submissions</p>
                  {lyricsSubmissions.length === 0 ? (
                    <p className="text-sm text-gray-400">No lyrics submissions yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {lyricsSubmissions.slice(0, 6).map((submission) => (
                        <div key={submission.id} className="rounded-lg border border-white/10 bg-surface px-4 py-3">
                          <p className="text-white text-sm font-medium">{submission.release_title}</p>
                          <p className="text-xs text-gray-500 mt-1">
                            {submission.track_title ? `Track ${submission.track_number}: ${submission.track_title}` : 'Release-level lyrics'}
                          </p>
                          <p className={`text-xs mt-2 ${
                            submission.status === 'approved'
                              ? 'text-emerald-300'
                              : submission.status === 'rejected'
                              ? 'text-red-300'
                              : 'text-amber-300'
                          }`}>
                            {submission.status}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </TabsContent>

          <TabsContent value="vault">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-surface border border-white/10 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Archive className="w-6 h-6 text-purple-400" />
                </div>
                <div>
                  <h2 className="font-unbounded font-semibold text-white">The Vault</h2>
                  <p className="text-sm text-gray-400">Access approved release assets and promo destinations.</p>
                </div>
              </div>

              {loadingVault ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
                </div>
              ) : vault.length === 0 ? (
                <div className="text-center py-16 text-gray-400">No approved releases in your vault yet.</div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {vault.map((item) => (
                    <div key={item.id} className="p-4 rounded-lg bg-surface-elevated border border-white/5">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-12 h-12 rounded bg-gradient-to-br from-[#0070f3]/30 to-purple-500/30 flex items-center justify-center">
                          <Music className="w-6 h-6 text-white" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">{item.title}</p>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <a href={`/s/${item.id}`} target="_blank" rel="noreferrer" className="block text-sm text-[#66a8ff] hover:text-white">
                          Open promo page
                        </a>
                        <a href={`/pre-save/${item.id}`} target="_blank" rel="noreferrer" className="block text-sm text-[#66a8ff] hover:text-white">
                          Open pre-save page
                        </a>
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
