import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Save,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { formatAcoustIdScore, getAcoustIdInsight } from '../../lib/moderation';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Checkbox } from '../../components/ui/checkbox';

const backendBaseUrl = (process.env.REACT_APP_BACKEND_URL || '').replace(/\/$/, '');

function sanitizeDisplayCode(value) {
  if (!value || String(value).startsWith('TRB')) return 'Not Assigned';
  return value;
}

function buildSplitSummary(release) {
  const collaboratorSplits = Array.isArray(release?.collaborator_splits) ? release.collaborator_splits : [];
  if (collaboratorSplits.length === 0) {
    return 'Owner keeps 100%';
  }

  const lines = collaboratorSplits.map((split) => `${split.email} - ${Number(split.share_percent || 0).toFixed(2)}%`);
  const ownerShare = release?.owner_split_percent ?? Math.max(0, 100 - collaboratorSplits.reduce((sum, split) => sum + Number(split.share_percent || 0), 0));
  lines.unshift(`Owner - ${Number(ownerShare || 0).toFixed(2)}%`);
  return lines.join(', ');
}

function MetadataRow({ label, value, onCopy }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-white/5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">{label}</p>
        <p className="text-white break-words">{value || '—'}</p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={onCopy}
        className="text-gray-400 hover:text-white hover:bg-white/5 shrink-0"
      >
        <Clipboard className="w-4 h-4" />
      </Button>
    </div>
  );
}

const moderationConfig = {
  CLEARED: { label: 'Cleared', className: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' },
  FLAGGED: { label: 'Flagged', className: 'bg-red-500/10 text-red-300 border border-red-500/30' },
  PROCESSING: { label: 'Scanning', className: 'bg-amber-500/10 text-amber-200 border border-amber-500/30' },
  PENDING: { label: 'Pending Scan', className: 'bg-surface-elevated text-gray-300 border border-white/10' },
};

export default function AdminExport() {
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pendingCount, setPendingCount] = useState(null);
  const [selectedRelease, setSelectedRelease] = useState(null);
  const [formState, setFormState] = useState({});
  const [actionLoading, setActionLoading] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const loadPageData = async () => {
    setLoading(true);
    try {
      const [{ data: countData }, { data: releasesData }] = await Promise.all([
        adminAPI.exportPendingCount(),
        adminAPI.getPendingSubmissions(),
      ]);
      setPendingCount(countData.pending_count);
      setReleases(releasesData);
      setSelectedIds((current) => current.filter((id) => releasesData.some((release) => release.id === id)));
      setFormState(
        Object.fromEntries(
          releasesData.map((release) => [
            release.id,
            {
              upc: release.upc && release.upc !== 'Not Assigned' ? release.upc : '',
              isrc: release.isrc && release.isrc !== 'Not Assigned' ? release.isrc : '',
            },
          ])
        )
      );
    } catch (err) {
      console.error('Failed to load pending submissions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPageData();
  }, []);

  const selectedForm = selectedRelease ? formState[selectedRelease.id] || { upc: '', isrc: '' } : { upc: '', isrc: '' };

  const buildUploadUrl = (release, type) => {
    if (!backendBaseUrl || !release?.id) return '';
    if (type === 'audio') {
      const ext = release?.audio_path?.split('.').pop() || 'wav';
      return `${backendBaseUrl}/uploads/audio/${release.id}_audio.${ext}`;
    }
    const ext = release?.artwork_path?.split('.').pop() || 'jpg';
    return `${backendBaseUrl}/uploads/artwork/${release.id}_artwork.${ext}`;
  };

  const buildCombinedSocials = (release) => {
    const handles = [];
    const collect = (artists = []) => {
      artists.forEach((artist) => {
        if (artist?.instagram) handles.push(artist.instagram);
        if (artist?.tiktok) handles.push(artist.tiktok);
      });
    };
    collect(release?.primary_artists_full);
    collect(release?.featured_artists_full);
    return [...new Set(handles.filter(Boolean))].join(', ');
  };

  const buildTrackUploadUrl = (track) => track?.audio_url || '';

  const renderAcoustIdInsight = (release, compact = false) => {
    const acoustIdInsight = getAcoustIdInsight(release);
    if (!acoustIdInsight) {
      return null;
    }

    if (compact) {
      if (acoustIdInsight.status === 'matched') {
        return (
          <p className="text-xs text-amber-200 mt-2">
            Match: {acoustIdInsight.title}
            {acoustIdInsight.artist_text ? ` by ${acoustIdInsight.artist_text}` : ''}
          </p>
        );
      }

      return (
        <p className="text-xs text-red-300 mt-2 line-clamp-3">
          {acoustIdInsight.source === 'pipeline' ? 'Pipeline error: ' : 'Probe error: '}
          {acoustIdInsight.error}
        </p>
      );
    }

    return (
      <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">
          {acoustIdInsight.source === 'pipeline' ? 'Moderation Insight' : 'AcoustID Insight'}
        </p>
        {acoustIdInsight.status === 'matched' ? (
          <>
            <p className="text-sm text-white">
              Matched track: <span className="font-medium">{acoustIdInsight.title}</span>
              {acoustIdInsight.artist_text ? ` by ${acoustIdInsight.artist_text}` : ''}
            </p>
            {acoustIdInsight.release_title && (
              <p className="text-xs text-gray-400 mt-1">Release: {acoustIdInsight.release_title}</p>
            )}
            {formatAcoustIdScore(acoustIdInsight.score) && (
              <p className="text-xs text-gray-400 mt-1">Confidence score: {formatAcoustIdScore(acoustIdInsight.score)}</p>
            )}
            <p className="text-xs text-amber-200 mt-2">{acoustIdInsight.claimant_note}</p>
            {acoustIdInsight.link && (
              <a
                href={acoustIdInsight.link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex text-xs text-[#66a8ff] hover:text-white mt-2"
              >
                Open MusicBrainz recording
              </a>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-white">
              {acoustIdInsight.source === 'pipeline'
                ? 'The moderation pipeline failed before it could finish.'
                : 'Probe failed before a match could be identified.'}
            </p>
            <p className="text-xs text-red-300 mt-2 whitespace-pre-wrap break-words">{acoustIdInsight.error}</p>
          </>
        )}
      </div>
    );
  };

  const metadataRows = useMemo(() => {
    if (!selectedRelease) return [];

    return [
      ['Title', selectedRelease.title],
      ['Primary Artists', selectedRelease.primary_artists?.join(', ')],
      ['Featured Artists', selectedRelease.featured_artists?.join(', ')],
      ['Instagram / TikTok', buildCombinedSocials(selectedRelease)],
      ['Genre', selectedRelease.genre],
      ['Language', selectedRelease.language],
      ['Release Date', selectedRelease.release_date],
      ['Transfer Release', selectedRelease.is_transfer ? 'YES' : 'NO'],
      ['Original Release Date', selectedRelease.original_release_date],
      ['Original UPC', sanitizeDisplayCode(selectedRelease.original_upc)],
      ['Original ISRC', sanitizeDisplayCode(selectedRelease.original_isrc)],
      ['Label Name', selectedRelease.label_name],
      ['Parent Label', selectedRelease.parent_label_name],
      ['Sublabel / Imprint', selectedRelease.sublabel_name],
      ['P-Line', selectedRelease.p_line],
      ['C-Line', selectedRelease.c_line],
      ['Explicit', selectedRelease.is_explicit || selectedRelease.explicit ? 'YES' : 'NO'],
      ['Rights Certified', selectedRelease.rights_certified ? `YES${selectedRelease.rights_certified_at ? ` • ${selectedRelease.rights_certified_at}` : ''}` : 'NO'],
      ['Rights Certification IP', selectedRelease.rights_certified_ip],
      ['Collaborator Splits', buildSplitSummary(selectedRelease)],
      ['Audio URL', buildUploadUrl(selectedRelease, 'audio')],
      ['Artwork URL', buildUploadUrl(selectedRelease, 'artwork')],
    ];
  }, [selectedRelease]);

  const handleCopy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value || '');
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(''), 1500);
    } catch (err) {
      console.error(`Failed to copy ${label}:`, err);
    }
  };

  const updateCode = (releaseId, field, value) => {
    setFormState((current) => ({
      ...current,
      [releaseId]: {
        ...(current[releaseId] || { upc: '', isrc: '' }),
        [field]: value,
      },
    }));
  };

  const handleMarkDistributed = async (release) => {
    const values = formState[release.id] || { upc: '', isrc: '' };
    setActionLoading(release.id);
    try {
      await adminAPI.markDistributed(release.id, values);
      setSuccessMessage(`${release.title} marked as distributed.`);
      if (selectedRelease?.id === release.id) {
        setSelectedRelease(null);
      }
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 2500);
    } catch (err) {
      console.error('Failed to mark as distributed:', err);
    } finally {
      setActionLoading('');
    }
  };

  const toggleSelected = (releaseId, checked) => {
    setSelectedIds((current) => (
      checked ? [...new Set([...current, releaseId])] : current.filter((id) => id !== releaseId)
    ));
  };

  const toggleAll = (checked) => {
    setSelectedIds(checked ? releases.map((release) => release.id) : []);
  };

  const handleBulkMarkDistributed = async () => {
    if (selectedIds.length === 0) return;
    const eligibleReleaseIds = releases
      .filter((release) => selectedIds.includes(release.id) && release.moderation_status === 'CLEARED')
      .map((release) => release.id);
    if (eligibleReleaseIds.length === 0) return;
    setActionLoading('bulk');
    try {
      await Promise.all(
        eligibleReleaseIds.map((releaseId) => adminAPI.markDistributed(releaseId, formState[releaseId] || { upc: '', isrc: '' }))
      );
      setSuccessMessage(`${eligibleReleaseIds.length} release${eligibleReleaseIds.length !== 1 ? 's' : ''} marked as distributed.`);
      setSelectedIds([]);
      await loadPageData();
      window.setTimeout(() => setSuccessMessage(''), 2500);
    } catch (err) {
      console.error('Failed to bulk mark distributed:', err);
    } finally {
      setActionLoading('');
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white" data-testid="admin-export-title">
                Pending Submissions Queue
              </h1>
              <p className="text-gray-400 text-sm">
                Review metadata, copy fields, and bridge approved releases into the distributor dashboard.
              </p>
            </div>
          </div>
        </div>

        {pendingCount !== null && (
          <div
            className={`p-4 rounded-lg border mb-6 flex items-center justify-between ${
              pendingCount > 0 ? 'bg-[#0070f3]/10 border-[#0070f3]/30' : 'bg-surface border-white/10'
            }`}
            data-testid="pending-export-counter"
          >
            <div className="flex items-center gap-3">
              {pendingCount > 0 ? (
                <AlertCircle className="w-5 h-5 text-[#0070f3]" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              )}
              <div>
                <p className="text-white font-semibold">
                  {pendingCount > 0 ? `${pendingCount} submission${pendingCount !== 1 ? 's' : ''} ready` : 'All caught up'}
                </p>
                <p className="text-sm text-gray-400">
                  {pendingCount > 0 ? 'Approved releases waiting for manual distributor entry' : 'No pending submissions in the bridge queue'}
                </p>
              </div>
            </div>
            {pendingCount > 0 && (
              <span className="text-2xl font-unbounded font-bold text-[#0070f3]">{pendingCount}</span>
            )}
          </div>
        )}

        {successMessage && (
          <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-sm mb-6">
            {successMessage}
          </div>
        )}

        {releases.length > 0 && (
          <div className="mb-4 flex items-center justify-between gap-4">
            <p className="text-sm text-gray-400">
              {selectedIds.length > 0 ? `${selectedIds.length} selected` : 'Select releases to apply bulk actions'}
            </p>
            <Button
              type="button"
              onClick={handleBulkMarkDistributed}
              disabled={selectedIds.length === 0 || actionLoading === 'bulk'}
              className="bg-emerald-500 hover:bg-emerald-600 text-white"
            >
              {actionLoading === 'bulk' ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              Bulk Mark as Distributed
            </Button>
          </div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-white/10 bg-surface overflow-hidden"
        >
          <div className="grid grid-cols-[0.45fr_1.6fr_1.2fr_0.9fr_1fr_1.1fr_1.1fr_0.9fr] gap-4 px-6 py-4 border-b border-white/10 text-xs uppercase tracking-[0.2em] text-gray-500 items-center">
            <span>
              <Checkbox
                checked={releases.length > 0 && selectedIds.length === releases.length}
                onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                aria-label="Select all submissions"
              />
            </span>
            <span>Title</span>
            <span>Artist</span>
            <span>Moderation</span>
            <span>Genre</span>
            <span>UPC</span>
            <span>ISRC</span>
            <span>Action</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
            </div>
          ) : releases.length === 0 ? (
            <div className="text-center py-20">
              <CheckCircle2 className="w-16 h-16 text-emerald-500/40 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-white mb-2">No pending submissions</h3>
              <p className="text-gray-400">Approved releases will appear here for manual distribution.</p>
            </div>
          ) : (
            releases.map((release, index) => (
              <motion.div
                key={release.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="grid grid-cols-[0.45fr_1.6fr_1.2fr_0.9fr_1fr_1.1fr_1.1fr_0.9fr] gap-4 px-6 py-5 border-b border-white/5 last:border-b-0 items-center"
                data-testid={`pending-submission-${release.id}`}
              >
                <div>
                  <Checkbox
                    checked={selectedIds.includes(release.id)}
                    onCheckedChange={(checked) => toggleSelected(release.id, Boolean(checked))}
                    aria-label={`Select ${release.title}`}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-white font-medium truncate">{release.title}</p>
                  <p className="text-xs text-gray-500 truncate">{release.release_date}</p>
                </div>
                <p className="text-gray-300 text-sm truncate">{release.primary_artists?.join(', ') || 'Unknown artist'}</p>
                <div>
                  <span className={`inline-flex px-3 py-1 rounded-full text-xs font-medium ${moderationConfig[release.moderation_status || 'PENDING']?.className || moderationConfig.PENDING.className}`}>
                    {moderationConfig[release.moderation_status || 'PENDING']?.label || release.moderation_status}
                  </span>
                  {release.moderation_reason && (
                    <p className="text-xs text-red-300 mt-2">{release.moderation_reason}</p>
                  )}
                  {renderAcoustIdInsight(release, true)}
                </div>
                <p className="text-gray-400 text-sm">{release.genre || '—'}</p>
                <Input
                  value={formState[release.id]?.upc || ''}
                  onChange={(e) => updateCode(release.id, 'upc', e.target.value)}
                  placeholder={sanitizeDisplayCode(release.upc)}
                  className="bg-surface-elevated border-white/10 text-white"
                  data-testid={`submission-upc-${release.id}`}
                />
                <Input
                  value={formState[release.id]?.isrc || ''}
                  onChange={(e) => updateCode(release.id, 'isrc', e.target.value)}
                  placeholder={sanitizeDisplayCode(release.isrc)}
                  className="bg-surface-elevated border-white/10 text-white"
                  data-testid={`submission-isrc-${release.id}`}
                />
                <div className="flex items-center gap-2">
                  {release.moderation_status === 'FLAGGED' ? (
                    <span className="text-xs text-red-300">Blocked</span>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSelectedRelease(release)}
                      className="border-white/10 text-white hover:bg-white/5"
                      data-testid={`view-submission-${release.id}`}
                    >
                      <Eye className="w-4 h-4 mr-2" />
                      View Data
                    </Button>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </motion.div>

        <Dialog open={!!selectedRelease} onOpenChange={(open) => !open && setSelectedRelease(null)}>
          <DialogContent className="bg-surface border-white/10 max-w-3xl">
            <DialogHeader>
              <DialogTitle className="text-white font-unbounded">
                {selectedRelease?.title || 'Submission Data'}
              </DialogTitle>
            </DialogHeader>

            {selectedRelease && (
              <div className="space-y-6">
                <div className="rounded-xl border border-white/10 bg-surface-elevated px-4 py-3 text-sm text-gray-400">
                  {copiedField ? `${copiedField} copied to clipboard.` : 'Copy any field below for fast manual entry.'}
                </div>

                {renderAcoustIdInsight(selectedRelease)}

                <div className="max-h-[48vh] overflow-y-auto rounded-xl border border-white/10 bg-surface-elevated px-4">
                  {metadataRows.map(([label, value]) => (
                    <MetadataRow key={label} label={label} value={value} onCopy={() => handleCopy(label, value)} />
                  ))}
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <a
                    href={adminAPI.downloadAssetsZipUrl(selectedRelease.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download All Assets Zip
                  </a>
                  <a
                    href={buildUploadUrl(selectedRelease, 'artwork')}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/5"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download Artwork
                  </a>
                </div>

                {(selectedRelease.tracks || []).length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-surface-elevated overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/10">
                      <h3 className="font-unbounded text-sm text-white">Tracklist</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-gray-500 border-b border-white/10">
                            <th className="px-4 py-3">#</th>
                            <th className="px-4 py-3">Title</th>
                            <th className="px-4 py-3">ISRC</th>
                            <th className="px-4 py-3">Asset</th>
                            <th className="px-4 py-3">Copy</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedRelease.tracks.map((track) => (
                            <tr key={track.id || track.track_number} className="border-b border-white/5 last:border-b-0">
                              <td className="px-4 py-3 text-gray-300">{track.track_number}</td>
                              <td className="px-4 py-3 text-white">{track.title}</td>
                              <td className="px-4 py-3 text-gray-300">{sanitizeDisplayCode(track.isrc)}</td>
                              <td className="px-4 py-3">
                                {buildTrackUploadUrl(track) ? (
                                  <a href={buildTrackUploadUrl(track)} target="_blank" rel="noreferrer" className="text-[#66a8ff] hover:text-white">
                                    Download
                                  </a>
                                ) : (
                                  <span className="text-gray-500">No file</span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <Button type="button" size="sm" variant="ghost" onClick={() => handleCopy(`Track ${track.track_number} Title`, track.title)} className="text-gray-300 hover:text-white">
                                    <Clipboard className="w-4 h-4" />
                                  </Button>
                                  <Button type="button" size="sm" variant="ghost" onClick={() => handleCopy(`Track ${track.track_number} ISRC`, sanitizeDisplayCode(track.isrc))} className="text-gray-300 hover:text-white">
                                    <Clipboard className="w-4 h-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">UPC</p>
                    <Input
                      value={selectedForm.upc}
                      onChange={(e) => updateCode(selectedRelease.id, 'upc', e.target.value)}
                      placeholder={sanitizeDisplayCode(selectedRelease.upc)}
                      className="bg-surface-elevated border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">ISRC</p>
                    <Input
                      value={selectedForm.isrc}
                      onChange={(e) => updateCode(selectedRelease.id, 'isrc', e.target.value)}
                      placeholder={sanitizeDisplayCode(selectedRelease.isrc)}
                      className="bg-surface-elevated border-white/10 text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    onClick={() => handleMarkDistributed(selectedRelease)}
                    disabled={actionLoading === selectedRelease.id || selectedRelease.moderation_status === 'FLAGGED'}
                    className="bg-emerald-500 hover:bg-emerald-600 text-white"
                    data-testid="mark-distributed-btn"
                  >
                    {actionLoading === selectedRelease.id ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Mark as Distributed
                  </Button>
                  <Button variant="ghost" onClick={() => setSelectedRelease(null)} className="text-gray-300 hover:text-white">
                    Close
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
