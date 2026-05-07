import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Clock3, Loader2, Music } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';

export default function AdminTakedowns() {
  const [releases, setReleases] = useState([]);
  const [publicRequests, setPublicRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [selectedReleaseIds, setSelectedReleaseIds] = useState([]);
  const [selectedPublicIds, setSelectedPublicIds] = useState([]);

  useEffect(() => {
    loadTakedowns();
  }, []);

  const loadTakedowns = async () => {
    setLoading(true);
    try {
      const [{ data: releaseData }, { data: publicData }] = await Promise.all([
        adminAPI.getTakedowns(),
        adminAPI.getPublicTakedownRequests(),
      ]);
      setReleases(releaseData);
      setPublicRequests(publicData);
      setSelectedReleaseIds((current) => current.filter((id) => releaseData.some((release) => release.id === id)));
      setSelectedPublicIds((current) => current.filter((id) => publicData.some((request) => request.id === id)));
    } catch (err) {
      console.error('Failed to load takedown queue:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkTakenDown = async (release) => {
    if (!window.confirm(`Mark "${release.title}" as taken down? This keeps the release in the user catalog and removes it from the active takedown queue.`)) {
      return;
    }

    setActionLoading(release.id);
    try {
      await adminAPI.purgeRelease(release.id);
      await loadTakedowns();
    } catch (err) {
      console.error('Failed to mark release as taken down:', err);
    } finally {
      setActionLoading('');
    }
  };

  const handleResolvePublicRequest = async (requestId) => {
    setActionLoading(requestId);
    try {
      await adminAPI.updatePublicTakedownRequest(requestId, 'resolved');
      await loadTakedowns();
    } catch (err) {
      console.error('Failed to update public takedown request:', err);
    } finally {
      setActionLoading('');
    }
  };

  const handleBulkMarkTakenDown = async () => {
    if (selectedReleaseIds.length === 0) return;
    if (!window.confirm(`Mark ${selectedReleaseIds.length} selected release${selectedReleaseIds.length !== 1 ? 's' : ''} as taken down? The records will stay in user catalogs.`)) {
      return;
    }

    setActionLoading('bulk-taken-down');
    try {
      await Promise.all(selectedReleaseIds.map((releaseId) => adminAPI.purgeRelease(releaseId)));
      setSelectedReleaseIds([]);
      await loadTakedowns();
    } catch (err) {
      console.error('Failed to mark releases as taken down:', err);
    } finally {
      setActionLoading('');
    }
  };

  const handleBulkResolvePublic = async () => {
    if (selectedPublicIds.length === 0) return;
    setActionLoading('bulk-public');
    try {
      await Promise.all(selectedPublicIds.map((requestId) => adminAPI.updatePublicTakedownRequest(requestId, 'resolved')));
      setSelectedPublicIds([]);
      await loadTakedowns();
    } catch (err) {
      console.error('Failed to bulk update public requests:', err);
    } finally {
      setActionLoading('');
    }
  };

  const toggleSelectedRelease = (releaseId, checked) => {
    setSelectedReleaseIds((current) => checked ? [...new Set([...current, releaseId])] : current.filter((id) => id !== releaseId));
  };

  const toggleAllReleases = (checked) => {
    setSelectedReleaseIds(checked ? releases.map((release) => release.id) : []);
  };

  const toggleSelectedPublic = (requestId, checked) => {
    setSelectedPublicIds((current) => checked ? [...new Set([...current, requestId])] : current.filter((id) => id !== requestId));
  };

  const toggleAllPublic = (checked) => {
    setSelectedPublicIds(checked ? publicRequests.map((request) => request.id) : []);
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/15 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-takedowns-title">
              Takedown Queue
            </h1>
            <p className="text-gray-400 text-sm">
              Review store removals and keep taken-down releases in user catalog history.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : releases.length === 0 && publicRequests.length === 0 ? (
          <div className="text-center py-20 border border-white/10 rounded-xl bg-surface">
            <Clock3 className="w-16 h-16 text-amber-300/50 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No takedowns pending</h3>
            <p className="text-gray-400">New takedown requests will appear here for final review.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {releases.length > 0 && (
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-gray-400">
                  {selectedReleaseIds.length > 0 ? `${selectedReleaseIds.length} release${selectedReleaseIds.length !== 1 ? 's' : ''} selected` : 'Select takedowns to mark taken down'}
                </p>
                <Button
                  onClick={handleBulkMarkTakenDown}
                  disabled={selectedReleaseIds.length === 0 || actionLoading === 'bulk-taken-down'}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  {actionLoading === 'bulk-taken-down' ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 mr-2" />
                  )}
                  Bulk Mark Taken Down
                </Button>
              </div>
            )}
            <div className="overflow-hidden rounded-xl border border-white/10 bg-surface">
              <div className="grid grid-cols-[0.45fr_2fr_1.5fr_1.25fr_1.5fr] gap-4 px-6 py-4 border-b border-white/10 text-xs uppercase tracking-[0.2em] text-gray-500 items-center">
                <span>
                  <Checkbox
                    checked={releases.length > 0 && selectedReleaseIds.length === releases.length}
                    onCheckedChange={(checked) => toggleAllReleases(Boolean(checked))}
                    aria-label="Select all takedown releases"
                  />
                </span>
                <span>Release Title</span>
                <span>Artist</span>
                <span>Request Date</span>
                <span>Action</span>
              </div>
              {releases.map((release, index) => (
                <motion.div
                  key={release.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.04 }}
                  className="grid grid-cols-[0.45fr_2fr_1.5fr_1.25fr_1.5fr] gap-4 px-6 py-5 border-b border-white/5 last:border-b-0 items-center"
                  data-testid={`takedown-row-${release.id}`}
                >
                  <div>
                    <Checkbox
                      checked={selectedReleaseIds.includes(release.id)}
                      onCheckedChange={(checked) => toggleSelectedRelease(release.id, Boolean(checked))}
                      aria-label={`Select ${release.title}`}
                    />
                  </div>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-lg bg-surface-elevated flex items-center justify-center shrink-0">
                      <Music className="w-6 h-6 text-gray-500" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-white font-medium truncate">{release.title}</p>
                      <p className="text-xs text-gray-500 truncate">{release.label_name}</p>
                    </div>
                  </div>
                  <p className="text-gray-300 text-sm">{release.primary_artists?.join(', ') || 'Unknown artist'}</p>
                  <p className="text-gray-400 text-sm">
                    {release.takedown_request_date ? new Date(release.takedown_request_date).toLocaleDateString() : 'Pending'}
                  </p>
                  <div className="text-xs text-gray-500">
                    <p>Released: {release.release_date || '—'}</p>
                    <p>Distributed: {release.status === 'takedown_requested' ? 'YES' : 'NO'}</p>
                  </div>
                  <div>
                    <Button
                      onClick={() => handleMarkTakenDown(release)}
                      disabled={actionLoading === release.id}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white"
                      data-testid={`purge-release-${release.id}`}
                    >
                      {actionLoading === release.id ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 mr-2" />
                      )}
                      Mark Taken Down
                    </Button>
                  </div>
                </motion.div>
              ))}
            </div>

            {publicRequests.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-white/10 bg-surface">
                <div className="px-6 py-4 border-b border-white/10">
                  <h2 className="font-unbounded text-lg text-white">Public Takedown Form Requests</h2>
                  <p className="text-sm text-gray-400 mt-1">Requests submitted by copyright holders outside the artist portal.</p>
                </div>
                <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between gap-4">
                  <p className="text-sm text-gray-400">
                    {selectedPublicIds.length > 0 ? `${selectedPublicIds.length} public request${selectedPublicIds.length !== 1 ? 's' : ''} selected` : 'Select public requests to mark reviewed'}
                  </p>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      checked={publicRequests.length > 0 && selectedPublicIds.length === publicRequests.length}
                      onCheckedChange={(checked) => toggleAllPublic(Boolean(checked))}
                      aria-label="Select all public takedown requests"
                    />
                    <Button
                      onClick={handleBulkResolvePublic}
                      disabled={selectedPublicIds.length === 0 || actionLoading === 'bulk-public'}
                      variant="outline"
                      className="border-white/10 text-white hover:bg-white/5"
                    >
                      {actionLoading === 'bulk-public' ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : null}
                      Bulk Mark Reviewed
                    </Button>
                  </div>
                </div>
                <div className="divide-y divide-white/5">
                  {publicRequests.map((request) => (
                    <div key={request.id} className="px-6 py-5">
                      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                        <div>
                          <div className="mb-3">
                            <Checkbox
                              checked={selectedPublicIds.includes(request.id)}
                              onCheckedChange={(checked) => toggleSelectedPublic(request.id, Boolean(checked))}
                              aria-label={`Select public takedown request ${request.id}`}
                            />
                          </div>
                          <p className="text-white font-medium">{request.name}</p>
                          <p className="text-sm text-gray-400">{request.email}</p>
                          <a href={request.infringing_link} target="_blank" rel="noreferrer" className="text-sm text-[#66a8ff] break-all">
                            {request.infringing_link}
                          </a>
                        </div>
                        <p className="text-sm text-gray-500">
                          {request.created_at ? new Date(request.created_at).toLocaleString() : ''}
                        </p>
                      </div>
                      <p className="text-sm text-gray-300 mt-3 whitespace-pre-wrap">{request.reason}</p>
                      {request.status !== 'resolved' && (
                        <div className="mt-4">
                          <Button
                            onClick={() => handleResolvePublicRequest(request.id)}
                            disabled={actionLoading === request.id}
                            variant="outline"
                            className="border-white/10 text-white hover:bg-white/5"
                          >
                            {actionLoading === request.id ? (
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            ) : null}
                            Mark Reviewed
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
