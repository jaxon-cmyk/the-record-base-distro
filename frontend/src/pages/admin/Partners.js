import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { 
  Users, Loader2, CheckCircle2, XCircle, Instagram, 
  Music2, Youtube, Calendar
} from 'lucide-react';
import { motion } from 'framer-motion';

function normalizeInstagramUrl(value) {
  const trimmed = value?.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://instagram.com/${trimmed.replace(/^@+/, '')}`;
}

function normalizeSpotifyUrl(value) {
  const trimmed = value?.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('spotify:artist:')) {
    const artistId = trimmed.split(':')[2];
    return artistId ? `https://open.spotify.com/artist/${artistId}` : '';
  }
  return trimmed;
}

function normalizeYouTubeUrl(value) {
  const trimmed = value?.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('@')) return `https://youtube.com/${trimmed}`;
  if (/^UC[\w-]+$/.test(trimmed)) return `https://www.youtube.com/channel/${trimmed}`;
  return `https://${trimmed}`;
}

export default function AdminPartners() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);

  useEffect(() => {
    loadApplications();
  }, []);

  const loadApplications = async () => {
    try {
      const { data } = await adminAPI.getPartners();
      setApplications(data);
    } catch (err) {
      console.error('Failed to load applications:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (appId) => {
    setActionLoading(appId);
    try {
      await adminAPI.approvePartner(appId);
      loadApplications();
    } catch (err) {
      console.error('Failed to approve:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (appId) => {
    setActionLoading(appId);
    try {
      await adminAPI.rejectPartner(appId);
      loadApplications();
    } catch (err) {
      console.error('Failed to reject:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const pendingApps = applications.filter(a => a.status === 'pending');
  const processedApps = applications.filter(a => a.status !== 'pending');

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-500/20 flex items-center justify-center">
              <Users className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-partners-title">
                Partner Applications
              </h1>
              <p className="text-gray-400 text-sm">
                Review partner program applications
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : pendingApps.length === 0 && processedApps.length === 0 ? (
          <div className="text-center py-20">
            <Users className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No applications</h3>
            <p className="text-gray-400">
              Partner applications will appear here
            </p>
          </div>
        ) : (
          <>
            {/* Pending Applications */}
            {pendingApps.length > 0 && (
              <div className="mb-8">
                <h2 className="font-semibold text-white mb-4">
                  Pending ({pendingApps.length})
                </h2>
                <div className="space-y-4">
                  {pendingApps.map((app, i) => (
                    (() => {
                      const instagramUrl = normalizeInstagramUrl(app.instagram);
                      const spotifyUrl = normalizeSpotifyUrl(app.spotify);
                      const youtubeUrl = normalizeYouTubeUrl(app.youtube);

                      return (
                    <motion.div
                      key={app.id || i}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="p-6 rounded-lg bg-surface border border-white/10"
                      data-testid={`partner-app-${app.id}`}
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-10 h-10 rounded-full bg-[#0070f3]/20 flex items-center justify-center">
                              <span className="text-[#0070f3] font-semibold">
                                {app.user_name?.charAt(0)?.toUpperCase() || 'U'}
                              </span>
                            </div>
                            <div>
                              <h3 className="font-semibold text-white">{app.user_name}</h3>
                              <p className="text-sm text-gray-400">{app.user_email}</p>
                            </div>
                          </div>

                          <p className="text-gray-300 mb-4">{app.description}</p>

                          <div className="flex flex-wrap gap-4 text-sm">
                            {instagramUrl && (
                              <a
                                href={instagramUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-[#0070f3] hover:underline"
                              >
                                <Instagram className="w-4 h-4" />
                                Instagram
                              </a>
                            )}
                            {spotifyUrl && (
                              <a
                                href={spotifyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-emerald-400 hover:underline"
                              >
                                <Music2 className="w-4 h-4" />
                                Spotify
                              </a>
                            )}
                            {youtubeUrl && (
                              <a
                                href={youtubeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-red-400 hover:underline"
                              >
                                <Youtube className="w-4 h-4" />
                                YouTube
                              </a>
                            )}
                            {app.monthly_listeners && (
                              <span className="text-gray-400">
                                {app.monthly_listeners.toLocaleString()} monthly listeners
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex gap-3">
                          <Button
                            onClick={() => handleApprove(app.id)}
                            disabled={actionLoading === app.id}
                            className="bg-emerald-500 hover:bg-emerald-600 text-white"
                            data-testid={`approve-partner-${app.id}`}
                          >
                            {actionLoading === app.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4 mr-2" />
                                Approve
                              </>
                            )}
                          </Button>
                          <Button
                            onClick={() => handleReject(app.id)}
                            disabled={actionLoading === app.id}
                            variant="outline"
                            className="border-red-500/50 text-red-400 hover:bg-red-500/10"
                            data-testid={`reject-partner-${app.id}`}
                          >
                            <XCircle className="w-4 h-4 mr-2" />
                            Reject
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                      );
                    })()
                  ))}
                </div>
              </div>
            )}

            {/* Processed Applications */}
            {processedApps.length > 0 && (
              <div>
                <h2 className="font-semibold text-white mb-4">
                  Processed ({processedApps.length})
                </h2>
                <div className="space-y-4">
                  {processedApps.map((app, i) => (
                    <div
                      key={app.id || i}
                      className="p-4 rounded-lg bg-surface border border-white/10 opacity-60"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                            <span className="text-gray-400 text-sm">
                              {app.user_name?.charAt(0)?.toUpperCase() || 'U'}
                            </span>
                          </div>
                          <div>
                            <p className="text-white">{app.user_name}</p>
                            <p className="text-xs text-gray-400">{app.user_email}</p>
                          </div>
                        </div>
                        <span className={`px-3 py-1 rounded-full text-xs ${
                          app.status === 'approved' 
                            ? 'bg-emerald-500/20 text-emerald-400' 
                            : 'bg-red-500/20 text-red-400'
                        }`}>
                          {app.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
