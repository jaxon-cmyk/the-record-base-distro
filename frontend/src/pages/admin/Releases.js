import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { getPlanSortRank } from '../../lib/entitlements';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import TrackList from '../../components/TrackList';
import { motion } from 'framer-motion';
import { Building2, Disc3, Loader2, Pencil, Search, Users } from 'lucide-react';

const categoryStyles = {
  manager_managed: {
    icon: Users,
    accent: 'text-cyan-300',
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/20',
  },
  label_accounts: {
    icon: Building2,
    accent: 'text-[#66a8ff]',
    bg: 'bg-[#0070f3]/10',
    border: 'border-[#0070f3]/20',
  },
  artist_accounts: {
    icon: Disc3,
    accent: 'text-emerald-300',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/20',
  },
};

const statusLabels = {
  draft: 'Draft',
  owner_review: 'Owner Review',
  pending: 'Pending',
  approved: 'Approved',
  distributed: 'Distributed',
  store_rejected: 'Rejected by Stores',
  rejected: 'Rejected',
  takedown_requested: 'Takedown Pending',
  deleted: 'Deleted',
};

const getGroupPlan = (group) => group?.owner?.plan || group?.owner?.subscription_plan || group?.owner?.current_plan || 'artist';

const sortSectionsByPlan = (items = []) => [...items].sort((left, right) => {
  const leftRank = left?.plan_rank ?? Math.min(...(left?.groups || []).map((group) => getPlanSortRank(getGroupPlan(group))));
  const rightRank = right?.plan_rank ?? Math.min(...(right?.groups || []).map((group) => getPlanSortRank(getGroupPlan(group))));
  return leftRank - rightRank || (left?.label || '').localeCompare(right?.label || '');
}).map((section) => ({
  ...section,
  groups: [...(section.groups || [])].sort((left, right) => {
    const leftRank = getPlanSortRank(getGroupPlan(left));
    const rightRank = getPlanSortRank(getGroupPlan(right));
    return leftRank - rightRank || (left?.title || '').localeCompare(right?.title || '');
  }),
}));

export default function AdminReleases() {
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState('');

  const loadLibrary = useCallback(async () => {
    setError('');
    try {
      const { data } = await adminAPI.getReleaseLibrary();
      setSections(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load admin release library:', err);
      setError(err.response?.data?.detail || 'Failed to load release library.');
      setSections([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const handleMarkStoreRejected = async (release) => {
    const reason = window.prompt('Why was this rejected by stores?', release.store_rejection_reason || 'Rejected by stores');
    if (reason === null) return;

    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.markStoreRejected(release.id, { reason });
      await loadLibrary();
    } catch (err) {
      console.error('Failed to mark release as store rejected:', err);
      setError(err.response?.data?.detail || 'Failed to mark the release as rejected by stores.');
    } finally {
      setActionLoadingId('');
    }
  };

  const handleMarkAcceptedByStores = async (release) => {
    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.markStoreAccepted(release.id);
      await loadLibrary();
    } catch (err) {
      console.error('Failed to mark release as accepted by stores:', err);
      setError(err.response?.data?.detail || 'Failed to mark the release as accepted by stores.');
    } finally {
      setActionLoadingId('');
    }
  };

  const handleDeleteRelease = async (release) => {
    if (!window.confirm(`Delete "${release.title}" from the system? This permanently removes the release and its assets.`)) {
      return;
    }

    setActionLoadingId(release.id);
    setError('');
    try {
      await adminAPI.purgeRelease(release.id);
      await loadLibrary();
    } catch (err) {
      console.error('Failed to delete release:', err);
      setError(err.response?.data?.detail || 'Failed to delete the release.');
    } finally {
      setActionLoadingId('');
    }
  };

  const filteredSections = useMemo(() => {
    const sourceSections = sortSectionsByPlan(sections);
    if (!search.trim()) return sourceSections;
    const searchValue = search.toLowerCase();

    return sortSectionsByPlan(sourceSections
      .map((section) => ({
        ...section,
        groups: section.groups
          .map((group) => ({
            ...group,
            releases: group.releases.filter((release) => {
              const haystack = [
                release.title,
                release.primary_artists?.join(' '),
                release.label_name,
                release.owner?.name,
                release.owner?.artist_name,
                release.owner?.label_name,
                release.owner?.email,
                release.assigned_artist_name,
              ].join(' ').toLowerCase();
              return haystack.includes(searchValue);
            }),
          }))
          .filter((group) => group.releases.length > 0),
      }))
      .filter((section) => section.groups.length > 0));
  }, [sections, search]);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-unbounded text-2xl font-bold text-white">Release Manager</h1>
            <p className="text-sm text-gray-400 mt-1">
              Browse every release by account type and jump into edit mode at any time.
            </p>
          </div>
          <div className="relative w-full lg:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search release, artist, label, or owner..."
              className="pl-10 bg-surface border-white/10 text-white"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-8 text-center text-red-200">
            <p className="font-medium">Release library could not be loaded.</p>
            <p className="mt-2 text-sm text-red-200/80">{error}</p>
            <Button
              type="button"
              onClick={() => {
                setLoading(true);
                loadLibrary();
              }}
              className="mt-4 bg-[#0070f3] hover:bg-[#328bf6] text-white"
            >
              Retry
            </Button>
          </div>
        ) : filteredSections.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-surface p-10 text-center text-gray-400">
            {search.trim() ? 'No releases matched this search.' : 'No releases are available in the library yet.'}
          </div>
        ) : (
          <div className="space-y-8">
            {filteredSections.map((section) => {
              const sectionStyle = categoryStyles[section.category] || categoryStyles.artist_accounts;
              const SectionIcon = sectionStyle.icon;

              return (
                <section key={section.category}>
                  <div className="flex items-center gap-3 mb-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${sectionStyle.bg} ${sectionStyle.border} border`}>
                      <SectionIcon className={`w-5 h-5 ${sectionStyle.accent}`} />
                    </div>
                    <div>
                      <h2 className="font-unbounded text-xl text-white">{section.label}</h2>
                      <p className="text-xs text-gray-500">
                        {section.groups.reduce((count, group) => count + group.releases.length, 0)} releases across {section.groups.length} section{section.groups.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-5">
                    {section.groups.map((group, groupIndex) => (
                      <motion.div
                        key={group.key}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: groupIndex * 0.03 }}
                        className="rounded-lg border border-white/10 bg-surface overflow-hidden"
                      >
                        <div className={`px-5 py-4 border-b border-white/10 ${sectionStyle.bg}`}>
                          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
                            <div>
                              <h3 className="text-white font-semibold">{group.title}</h3>
                              <p className="text-xs text-gray-300">
                                {(group.owner?.artist_name || group.owner?.label_name || group.owner?.name || group.owner?.email || 'Unknown owner')}
                                {group.owner?.email ? ` • ${group.owner.email}` : ''}
                              </p>
                            </div>
                            <p className="text-xs text-gray-300 uppercase tracking-[0.2em]">
                              {(group.owner?.plan || 'no plan').replace('_', ' ')} • {(group.owner?.role || 'unknown role').replace('_', ' ')}
                            </p>
                          </div>
                        </div>

                        <div className="divide-y divide-white/5">
                          {group.releases.map((release) => (
                            <div key={release.id} className="px-5 py-4 flex flex-col xl:flex-row xl:items-center gap-4">
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-3 mb-1">
                                  <p className="text-white font-medium truncate">{release.title}</p>
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-white/10 text-gray-300">
                                    {statusLabels[release.status] || release.status}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[#0070f3]/10 text-[#66a8ff]">
                                    {release.label_name || 'The Record Base'}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-400 truncate">
                                  {release.primary_artists?.join(', ') || 'Unknown artist'}
                                </p>
                                <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-gray-500">
                                  <span>Release date: {release.release_date || 'TBA'}</span>
                                  <span>Created: {release.created_at ? new Date(release.created_at).toLocaleDateString() : 'Unknown'}</span>
                                  {release.assigned_artist_name && <span>Assigned artist: {release.assigned_artist_name}</span>}
                                </div>
                                {release.tracks?.length > 0 && (
                                  <div className="mt-4 max-w-2xl">
                                    <TrackList tracks={release.tracks} title="Songs in this album" />
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-2">
                                <Link to={`/upload?releaseId=${release.id}`}>
                                  <Button className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                                    <Pencil className="w-4 h-4 mr-2" />
                                    Edit Release
                                  </Button>
                                </Link>
                                {release.status === 'distributed' && (
                                  <Button
                                    variant="outline"
                                    disabled
                                    className="border-emerald-500/20 text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/10"
                                  >
                                    Sent to Stores
                                  </Button>
                                )}
                                {release.status === 'store_rejected' ? (
                                  <Button
                                    variant="outline"
                                    onClick={() => handleMarkAcceptedByStores(release)}
                                    disabled={actionLoadingId === release.id}
                                    className="border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/10"
                                  >
                                    {actionLoadingId === release.id ? (
                                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : null}
                                    Accepted by Stores
                                  </Button>
                                ) : (
                                  <Button
                                    variant="outline"
                                    onClick={() => handleMarkStoreRejected(release)}
                                    disabled={actionLoadingId === release.id}
                                    className="border-red-500/20 text-red-300 hover:bg-red-500/10"
                                  >
                                    {actionLoadingId === release.id ? (
                                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : null}
                                    Rejected by Stores
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  onClick={() => handleDeleteRelease(release)}
                                  disabled={actionLoadingId === release.id}
                                  className="border-red-500/20 text-red-300 hover:bg-red-500/10"
                                >
                                  {actionLoadingId === release.id ? (
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  ) : null}
                                  Delete Release
                                </Button>
                                {release.smart_link_url && (
                                  <a href={release.smart_link_url} target="_blank" rel="noreferrer">
                                    <Button variant="outline" className="border-white/10 text-white hover:bg-white/5">
                                      Open Promo Link
                                    </Button>
                                  </a>
                                )}
                                {release.pre_save_url && release.release_date && new Date(release.release_date) > new Date() && (
                                  <a href={release.pre_save_url} target="_blank" rel="noreferrer">
                                    <Button variant="outline" className="border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/10">
                                      Open Pre-Save Page
                                    </Button>
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
