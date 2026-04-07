import { useState, useEffect } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '../../components/ui/select';
import { 
  Sparkles, Loader2, Youtube, CheckCircle2, XCircle, 
  Clock, Mail, ExternalLink
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';

const statusOptions = [
  { value: 'pending', label: 'Pending', color: 'text-amber-400' },
  { value: 'approved', label: 'Approved', color: 'text-emerald-400' },
  { value: 'rejected', label: 'Rejected', color: 'text-red-400' }
];

export default function AdminSpecialAccess() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    loadRequests();
  }, []);

  const loadRequests = async () => {
    try {
      const { data } = await adminAPI.getSpecialAccessRequests();
      setRequests(data);
    } catch (err) {
      console.error('Failed to load requests:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (requestId, status) => {
    setUpdating(requestId);
    try {
      await adminAPI.updateSpecialAccessRequest(requestId, status);
      loadRequests();
    } catch (err) {
      console.error('Failed to update request:', err);
    } finally {
      setUpdating(null);
    }
  };

  const youtubeRequests = requests.filter(r => r.type === 'youtube_oac');
  const spotifyRequests = requests.filter(r => r.type === 'spotify_verification');

  const filteredYoutube = filter === 'all' ? youtubeRequests : youtubeRequests.filter(r => r.status === filter);
  const filteredSpotify = filter === 'all' ? spotifyRequests : spotifyRequests.filter(r => r.status === filter);

  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending': return Clock;
      case 'approved': return CheckCircle2;
      case 'rejected': return XCircle;
      default: return Clock;
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#0070f3]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-special-access-title">
                Special Access Requests
              </h1>
              <p className="text-gray-400 text-sm">
                Manage YouTube OAC and Spotify verification requests
              </p>
            </div>
          </div>

          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-40 bg-surface border-white/10 text-white">
              <SelectValue placeholder="Filter" />
            </SelectTrigger>
            <SelectContent className="bg-surface border-white/10">
              <SelectItem value="all" className="text-white">All Status</SelectItem>
              <SelectItem value="pending" className="text-white">Pending</SelectItem>
              <SelectItem value="approved" className="text-white">Approved</SelectItem>
              <SelectItem value="rejected" className="text-white">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <Tabs defaultValue="youtube" className="space-y-6">
            <TabsList className="bg-surface border border-white/10 p-1">
              <TabsTrigger 
                value="youtube" 
                className="data-[state=active]:bg-red-500 data-[state=active]:text-white text-gray-400"
              >
                <Youtube className="w-4 h-4 mr-2" />
                YouTube OAC ({youtubeRequests.length})
              </TabsTrigger>
              <TabsTrigger 
                value="spotify" 
                className="data-[state=active]:bg-emerald-500 data-[state=active]:text-white text-gray-400"
              >
                <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
                </svg>
                Spotify ({spotifyRequests.length})
              </TabsTrigger>
            </TabsList>

            {/* YouTube OAC Requests */}
            <TabsContent value="youtube">
              {filteredYoutube.length === 0 ? (
                <div className="text-center py-16">
                  <Youtube className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                  <p className="text-gray-400">No YouTube OAC requests</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredYoutube.map((req, i) => {
                    const StatusIcon = getStatusIcon(req.status);
                    const statusConfig = statusOptions.find(s => s.value === req.status) || statusOptions[0];

                    return (
                      <motion.div
                        key={req.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="p-6 rounded-lg bg-surface border border-white/10"
                        data-testid={`youtube-request-${req.id}`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                          <div className="flex items-center gap-3 lg:w-48 shrink-0">
                            <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center">
                              <Youtube className="w-5 h-5 text-red-500" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate">{req.user_email}</p>
                              <p className="text-xs text-gray-400">
                                {new Date(req.created_at).toLocaleDateString()}
                              </p>
                            </div>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="grid sm:grid-cols-2 gap-4 text-sm">
                              <div>
                                <span className="text-gray-500">Channel ID</span>
                                <p className="text-white font-mono truncate">{req.channel_id}</p>
                              </div>
                              {req.topic_link && (
                                <div>
                                  <span className="text-gray-500">Topic Channel</span>
                                  <a 
                                    href={req.topic_link} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-[#0070f3] hover:underline flex items-center gap-1"
                                  >
                                    View <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="lg:w-40 shrink-0">
                            <Select 
                              value={req.status} 
                              onValueChange={(value) => handleStatusChange(req.id, value)}
                              disabled={updating === req.id}
                            >
                              <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                                {updating === req.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <span className={statusConfig.color}>{statusConfig.label}</span>
                                )}
                              </SelectTrigger>
                              <SelectContent className="bg-surface border-white/10">
                                {statusOptions.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value} className="text-white">
                                    <span className={opt.color}>{opt.label}</span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* Spotify Requests */}
            <TabsContent value="spotify">
              {filteredSpotify.length === 0 ? (
                <div className="text-center py-16">
                  <svg className="w-16 h-16 text-gray-600 mx-auto mb-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
                  </svg>
                  <p className="text-gray-400">No Spotify verification requests</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredSpotify.map((req, i) => {
                    const StatusIcon = getStatusIcon(req.status);
                    const statusConfig = statusOptions.find(s => s.value === req.status) || statusOptions[0];

                    return (
                      <motion.div
                        key={req.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="p-6 rounded-lg bg-surface border border-white/10"
                        data-testid={`spotify-request-${req.id}`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                          <div className="flex items-center gap-3 lg:w-48 shrink-0">
                            <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center">
                              <svg className="w-5 h-5 text-emerald-400" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
                              </svg>
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate">{req.user_email}</p>
                              <p className="text-xs text-gray-400">
                                {new Date(req.created_at).toLocaleDateString()}
                              </p>
                            </div>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="text-sm">
                              <span className="text-gray-500">Spotify URI</span>
                              <div className="flex items-center gap-2">
                                <p className="text-white font-mono truncate">{req.spotify_uri}</p>
                                <a 
                                  href={`https://open.spotify.com/artist/${req.spotify_uri?.split(':')[2]}`}
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="text-emerald-400 hover:text-emerald-300"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                </a>
                              </div>
                            </div>
                          </div>

                          <div className="lg:w-40 shrink-0">
                            <Select 
                              value={req.status} 
                              onValueChange={(value) => handleStatusChange(req.id, value)}
                              disabled={updating === req.id}
                            >
                              <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                                {updating === req.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <span className={statusConfig.color}>{statusConfig.label}</span>
                                )}
                              </SelectTrigger>
                              <SelectContent className="bg-surface border-white/10">
                                {statusOptions.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value} className="text-white">
                                    <span className={opt.color}>{opt.label}</span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>
    </Layout>
  );
}
