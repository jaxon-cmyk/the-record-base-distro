import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { motion } from 'framer-motion';
import { ExternalLink, Loader2, Search, Sparkles } from 'lucide-react';

const statusOptions = [
  { value: 'pending', label: 'Pending', color: 'text-amber-300' },
  { value: 'approved', label: 'Approved', color: 'text-emerald-300' },
  { value: 'rejected', label: 'Rejected', color: 'text-red-300' },
];

const typeLabels = {
  youtube_oac: 'YouTube OAC',
  spotify_verification: 'Spotify Verification',
  fixer_request: 'Fixer Request',
  social_media_back: 'Social Media Pack',
  spotify_promo: 'Spotify Free Campaign',
  playlist_pitch: 'Playlist Prioritizing',
};

export default function AdminSpecialAccess() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const loadRequests = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getSpecialAccessRequests();
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load special access requests:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      if (typeFilter !== 'all' && request.type !== typeFilter) return false;
      if (statusFilter !== 'all' && request.status !== statusFilter) return false;
      const haystack = [
        request.user_email,
        request.release_title,
        request.details,
        request.platform,
        request.issue_type,
        typeLabels[request.type] || (request.type === 'content_id' ? 'Social Media Pack' : request.type),
      ].join(' ').toLowerCase();
      return haystack.includes(search.toLowerCase());
    });
  }, [requests, typeFilter, statusFilter, search]);

  const handleStatusChange = async (requestId, status) => {
    setUpdating(requestId);
    try {
      await adminAPI.updateSpecialAccessRequest(requestId, status);
      await loadRequests();
    } catch (err) {
      console.error('Failed to update special access request:', err);
    } finally {
      setUpdating('');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#66a8ff]" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-special-access-title">
                Special Access Requests
              </h1>
              <p className="text-sm text-gray-400">Manage OAC, fixer, Social Media Pack, Spotify promo, and playlist support requests.</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-full sm:w-52 bg-surface border-white/10 text-white">
                <SelectValue placeholder="Filter type" />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">All Types</SelectItem>
                {Object.entries(typeLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value} className="text-white">{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-44 bg-surface border-white/10 text-white">
                <SelectValue placeholder="Filter status" />
              </SelectTrigger>
              <SelectContent className="bg-surface border-white/10">
                <SelectItem value="all" className="text-white">All Statuses</SelectItem>
                {statusOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value} className="text-white">{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="relative mb-6 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search requests..." className="pl-10 bg-surface border-white/10 text-white" />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-surface p-10 text-center text-gray-400">
            No matching special access requests found.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRequests.map((request, index) => (
              <motion.div
                key={request.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="rounded-lg border border-white/10 bg-surface p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start gap-6">
                  <div className="lg:w-64 shrink-0">
                    <p className="text-white font-medium">{typeLabels[request.type] || (request.type === 'content_id' ? 'Social Media Pack' : request.type)}</p>
                    <p className="text-sm text-gray-400 mt-1">{request.release_title || 'Untitled release'}</p>
                    <p className="text-xs text-gray-500 mt-2">{request.user_email}</p>
                    <p className="text-xs text-gray-500 mt-1">{new Date(request.created_at).toLocaleString()}</p>
                  </div>

                  <div className="flex-1 space-y-3">
                    {request.channel_id && (
                      <p className="text-sm text-gray-200">Channel ID: <span className="font-mono text-white">{request.channel_id}</span></p>
                    )}
                    {request.spotify_uri && (
                      <p className="text-sm text-gray-200">Spotify URI: <span className="font-mono text-white">{request.spotify_uri}</span></p>
                    )}
                    {request.platform && (
                      <p className="text-sm text-gray-200">Platform: <span className="text-white">{request.platform.replace(/_/g, ' ')}</span></p>
                    )}
                    {request.issue_type && (
                      <p className="text-sm text-gray-200">Issue Type: <span className="text-white">{request.issue_type.replace(/_/g, ' ')}</span></p>
                    )}
                    {request.details && (
                      <div className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-200 whitespace-pre-wrap">
                        {request.details}
                      </div>
                    )}
                    {request.topic_link && (
                      <a href={request.topic_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-[#66a8ff] hover:text-white">
                        Open topic link
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>

                  <div className="lg:w-44 shrink-0">
                    <Select value={request.status} onValueChange={(value) => handleStatusChange(request.id, value)} disabled={updating === request.id}>
                      <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                        {updating === request.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <SelectValue placeholder="Set status" />}
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {statusOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value} className="text-white">
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="mt-3 space-y-2">
                      {statusOptions.map((option) => (
                        <Button
                          key={option.value}
                          type="button"
                          variant="ghost"
                          onClick={() => handleStatusChange(request.id, option.value)}
                          disabled={updating === request.id || request.status === option.value}
                          className={`w-full justify-start ${option.color} hover:bg-white/5`}
                        >
                          {option.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
