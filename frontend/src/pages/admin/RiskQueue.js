import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Save,
  RotateCcw,
} from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

const tierStyles = {
  high: 'border-red-500/30 bg-red-500/10 text-red-200',
  medium: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  low: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
};

const statusLabels = {
  pending: 'Pending',
  approved: 'Approved',
  pending_distribution: 'Pending Distribution',
  distributed: 'Distributed',
  rejected: 'Rejected',
  store_rejected: 'Store Rejected',
  takedown_requested: 'Takedown Pending',
  takedown_completed: 'Taken Down',
};

const formatOwnerName = (owner) => (
  owner?.label_name
  || owner?.artist_name
  || owner?.name
  || owner?.email
  || 'Unknown account'
);

const formatPlanLabel = (value) => (value || 'artist').replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());

function RiskMeter({ score }) {
  const width = Math.max(0, Math.min(100, Number(score || 0)));
  const barClass = width >= 75 ? 'bg-red-400' : width >= 45 ? 'bg-amber-300' : 'bg-emerald-300';

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs uppercase tracking-[0.18em] text-gray-500">Risk Score</span>
        <span className="font-unbounded text-xl text-white">{width}</span>
      </div>
      <div className="h-2 rounded-full bg-white/10">
        <div className={`h-2 rounded-full ${barClass}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export default function AdminRiskQueue() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [scoring, setScoring] = useState(null);
  const [minimumScore, setMinimumScore] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scoreDrafts, setScoreDrafts] = useState({});
  const [scoreSavingId, setScoreSavingId] = useState('');
  const [strikeSavingId, setStrikeSavingId] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.getRiskQueue(minimumScore);
      const nextItems = Array.isArray(data?.items) ? data.items : [];
      setItems(nextItems);
      setScoreDrafts(Object.fromEntries(nextItems.map((item) => [
        item.owner?.id,
        {
          score: String(item.manual_score ?? item.score ?? 100),
          reason: item.manual_score_reason || '',
        },
      ]).filter(([id]) => Boolean(id))));
      setSummary(data?.summary || null);
      setScoring(data?.scoring || null);
    } catch (err) {
      console.error('Failed to load risk queue:', err);
      setError(err.response?.data?.detail || 'Failed to load risk queue.');
    } finally {
      setLoading(false);
    }
  }, [minimumScore]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => {
      const owner = item.owner || {};
      return [
        owner.email,
        owner.name,
        owner.artist_name,
        owner.label_name,
        owner.plan,
        item.label,
        ...(item.reasons || []),
        ...(item.recent_releases || []).map((release) => release.title),
      ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
    });
  }, [items, search]);

  const highRiskCount = summary?.high_risk || 0;
  const mediumRiskCount = summary?.medium_risk || 0;
  const lowRiskCount = summary?.low_risk || 0;
  const canInitiateStrikes = user?.role === 'owner';

  const updateScoreDraft = (ownerId, field, value) => {
    setScoreDrafts((current) => ({
      ...current,
      [ownerId]: {
        score: current[ownerId]?.score ?? '',
        reason: current[ownerId]?.reason ?? '',
        [field]: value,
      },
    }));
  };

  const handleSaveScore = async (item) => {
    const ownerId = item.owner?.id;
    if (!ownerId) return;
    const draft = scoreDrafts[ownerId] || {};
    const score = Number(draft.score);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      setError('Manual risk score must be between 0 and 100.');
      return;
    }

    setScoreSavingId(ownerId);
    setError('');
    try {
      await adminAPI.updateRiskScore(ownerId, {
        score,
        reason: draft.reason || undefined,
      });
      await loadQueue();
    } catch (err) {
      console.error('Failed to update risk score:', err);
      setError(err.response?.data?.detail || 'Failed to update risk score.');
    } finally {
      setScoreSavingId('');
    }
  };

  const handleClearScore = async (item) => {
    const ownerId = item.owner?.id;
    if (!ownerId) return;

    setScoreSavingId(ownerId);
    setError('');
    try {
      await adminAPI.updateRiskScore(ownerId, { clear_override: true });
      await loadQueue();
    } catch (err) {
      console.error('Failed to clear risk score:', err);
      setError(err.response?.data?.detail || 'Failed to clear manual risk score.');
    } finally {
      setScoreSavingId('');
    }
  };

  const handleLogStrike = async (item) => {
    const ownerId = item.owner?.id;
    if (!ownerId) return;

    const categoryAnswer = window.prompt(
      'Strike category: type "streaming" for streaming bots or "copyright" for copyrighted upload.',
      'streaming',
    );
    if (categoryAnswer === null) return;
    const normalizedCategory = categoryAnswer.trim().toLowerCase().startsWith('copy')
      ? 'copyright_upload'
      : 'streaming_bots';

    const reason = window.prompt(
      'Reason/evidence for this strike:',
      normalizedCategory === 'streaming_bots'
        ? 'Streaming bot activity was found on this account.'
        : 'Copyrighted music was uploaded without proper rights clearance.',
    );
    if (reason === null) return;

    const paidBottingConfirmed = normalizedCategory === 'streaming_bots'
      ? window.confirm('Was paid streaming bot activity confirmed? Strike 2+ will apply a $100 takedown fee if yes.')
      : false;

    setStrikeSavingId(ownerId);
    setError('');
    try {
      await adminAPI.createRiskStrike(ownerId, {
        category: normalizedCategory,
        reason,
        paid_botting_confirmed: paidBottingConfirmed,
      });
      await loadQueue();
    } catch (err) {
      console.error('Failed to log risk strike:', err);
      setError(err.response?.data?.detail || 'Failed to log risk strike.');
    } finally {
      setStrikeSavingId('');
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-500/15">
                <ShieldAlert className="h-5 w-5 text-red-300" />
              </div>
              <div>
                <h1 className="font-unbounded text-2xl font-bold text-white">Risk Queue</h1>
                <p className="text-sm text-gray-400">Score accounts by release history, review outcomes, and active risk signals.</p>
              </div>
            </div>
          </div>
          <Button asChild variant="outline" className="border-white/10 text-gray-200 hover:bg-white/5">
            <Link to="/admin/queue">Open Release Queue</Link>
          </Button>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-surface p-4">
            <p className="mb-1 text-xs uppercase tracking-[0.2em] text-gray-500">Accounts</p>
            <p className="font-unbounded text-2xl text-white">{summary?.total_accounts || 0}</p>
          </div>
          <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
            <p className="mb-1 text-xs uppercase tracking-[0.2em] text-red-300">High</p>
            <p className="font-unbounded text-2xl text-red-200">{highRiskCount}</p>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
            <p className="mb-1 text-xs uppercase tracking-[0.2em] text-amber-300">Review</p>
            <p className="font-unbounded text-2xl text-amber-200">{mediumRiskCount}</p>
          </div>
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
            <p className="mb-1 text-xs uppercase tracking-[0.2em] text-emerald-300">Low</p>
            <p className="font-unbounded text-2xl text-emerald-200">{lowRiskCount}</p>
          </div>
        </div>

        <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search accounts, releases, plans, or reasons..."
              className="border-white/10 bg-surface pl-10 text-white"
            />
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-surface px-3 py-2">
            <SlidersHorizontal className="h-4 w-4 text-gray-400" />
            <label className="text-xs uppercase tracking-[0.16em] text-gray-500" htmlFor="risk-minimum">Min</label>
            <select
              id="risk-minimum"
              value={minimumScore}
              onChange={(event) => setMinimumScore(Number(event.target.value))}
              className="h-9 flex-1 rounded-md border border-white/10 bg-surface-elevated px-3 text-sm text-white outline-none"
            >
              <option value={0}>All scores</option>
              <option value={45}>Review and high</option>
              <option value={75}>High only</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#0070f3]" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-surface p-10 text-center">
            <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-emerald-300/70" />
            <h2 className="text-lg font-semibold text-white">No matching risk profiles</h2>
            <p className="mt-2 text-sm text-gray-400">Try lowering the minimum score or clearing the search.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((item, index) => {
              const owner = item.owner || {};
              const counts = item.counts || {};
              const pendingCount = counts.pending || 0;
              const acceptedCount = (counts.approved || 0) + (counts.distributed || 0);
              const negativeCount = (counts.rejected || 0) + (counts.store_rejected || 0);
              const strikeCount = counts.risk_strikes || 0;
              return (
                <motion.div
                  key={owner.id || owner.email || `${formatOwnerName(owner)}-${index}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  className="rounded-xl border border-white/10 bg-surface p-5"
                >
                  <div className="grid gap-5 lg:grid-cols-[1fr_240px]">
                    <div>
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <h2 className="font-unbounded text-xl text-white">{formatOwnerName(owner)}</h2>
                        <span className={`rounded-full border px-3 py-1 text-xs font-medium ${tierStyles[item.tier] || tierStyles.low}`}>
                          {item.label || 'Low Risk'}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                          {formatPlanLabel(owner.plan)}
                        </span>
                      </div>
                      <p className="mb-4 text-sm text-gray-400">{owner.email || 'No email on file'}</p>

                      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                        <div className="rounded-lg border border-white/10 bg-surface-elevated p-3">
                          <p className="text-xs text-gray-500">Pending</p>
                          <p className="mt-1 text-lg text-white">{pendingCount}</p>
                        </div>
                        <div className="rounded-lg border border-emerald-500/15 bg-emerald-500/5 p-3">
                          <p className="text-xs text-emerald-300/80">Accepted</p>
                          <p className="mt-1 text-lg text-emerald-200">{acceptedCount}</p>
                        </div>
                        <div className="rounded-lg border border-red-500/15 bg-red-500/5 p-3">
                          <p className="text-xs text-red-300/80">Rejected</p>
                          <p className="mt-1 text-lg text-red-200">{negativeCount}</p>
                        </div>
                        <div className="rounded-lg border border-amber-500/15 bg-amber-500/5 p-3">
                          <p className="text-xs text-amber-300/80">Flags</p>
                          <p className="mt-1 text-lg text-amber-200">{counts.moderation_flagged || 0}</p>
                        </div>
                        <div className="rounded-lg border border-red-500/15 bg-red-500/5 p-3">
                          <p className="text-xs text-red-300/80">Strikes</p>
                          <p className="mt-1 text-lg text-red-200">{strikeCount}</p>
                        </div>
                      </div>

                      {strikeCount > 0 && (
                        <div className="mb-4 rounded-lg border border-red-500/20 bg-red-500/5 p-4">
                          <div className="mb-2 flex items-center gap-2">
                            <ShieldAlert className="h-4 w-4 text-red-300" />
                            <p className="text-xs uppercase tracking-[0.18em] text-red-200">Policy Strikes</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(item.strikes?.items || []).map((strike) => (
                              <span key={strike.id} className="rounded-full border border-red-500/20 bg-black/20 px-3 py-1 text-xs text-red-100">
                                Strike {strike.strike_number}: {strike.category_label || 'Policy'} - {strike.action_label || 'Logged'}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid gap-4 lg:grid-cols-2">
                        <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                          <div className="mb-2 flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-amber-300" />
                            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Risk Drivers</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(item.reasons || []).map((reason) => (
                              <span key={reason} className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-gray-200">
                                {reason}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                          <div className="mb-2 flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                            <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Lowering Signals</p>
                          </div>
                          {(item.positive_signals || []).length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {item.positive_signals.map((signal) => (
                                <span key={signal} className="rounded-full border border-emerald-500/15 bg-emerald-500/5 px-3 py-1 text-xs text-emerald-100">
                                  {signal}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-sm text-gray-400">No positive release-history signals yet.</p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-surface-elevated p-4">
                      <div className="mb-5 flex items-center gap-2">
                        <Gauge className="h-4 w-4 text-[#66a8ff]" />
                        <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Account Review</p>
                      </div>
                      <RiskMeter score={item.score} />
                      <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Manual Score</p>
                          {item.is_manual_score ? (
                            <span className="rounded-full border border-[#0070f3]/25 bg-[#0070f3]/10 px-2 py-0.5 text-[11px] text-[#66a8ff]">
                              Override active
                            </span>
                          ) : (
                            <span className="text-[11px] text-gray-500">Auto {item.automated_score}</span>
                          )}
                        </div>
                        {item.is_manual_score && (
                          <p className="mb-2 text-xs text-gray-400">
                            Auto score: <span className="text-white">{item.automated_score}</span>
                          </p>
                        )}
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          value={scoreDrafts[owner.id]?.score ?? ''}
                          onChange={(event) => updateScoreDraft(owner.id, 'score', event.target.value)}
                          className="mb-2 h-9 border-white/10 bg-surface text-white"
                        />
                        <Input
                          value={scoreDrafts[owner.id]?.reason ?? ''}
                          onChange={(event) => updateScoreDraft(owner.id, 'reason', event.target.value)}
                          placeholder="Reason for manual score..."
                          className="mb-3 h-9 border-white/10 bg-surface text-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSaveScore(item)}
                            disabled={scoreSavingId === owner.id}
                            className="bg-[#0070f3] text-white hover:bg-[#328bf6]"
                          >
                            {scoreSavingId === owner.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Save className="h-3.5 w-3.5" />
                            )}
                            Save
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleClearScore(item)}
                            disabled={scoreSavingId === owner.id || !item.is_manual_score}
                            className="border-white/10 text-gray-200 hover:bg-white/5"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Auto
                          </Button>
                          {canInitiateStrikes && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleLogStrike(item)}
                              disabled={strikeSavingId === owner.id}
                              className="border-red-500/25 text-red-200 hover:bg-red-500/10"
                            >
                              {strikeSavingId === owner.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5" />
                              )}
                              Log Strike
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="mt-5 space-y-2">
                        {(item.recent_releases || []).slice(0, 4).map((release) => (
                          <Link
                            key={release.id}
                            to={`/admin/releases?search=${encodeURIComponent(release.title || '')}`}
                            className="block rounded-lg border border-white/10 bg-black/20 px-3 py-2 transition-colors hover:border-[#0070f3]/30 hover:bg-[#0070f3]/5"
                          >
                            <p className="truncate text-sm text-white">{release.title}</p>
                            <p className="mt-1 text-xs text-gray-500">
                              {statusLabels[release.status] || release.status || 'Unknown'}
                              {release.release_date ? ` - ${release.release_date}` : ''}
                            </p>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {scoring && (
          <div className="mt-8 rounded-xl border border-white/10 bg-surface p-5">
            <p className="mb-3 text-xs uppercase tracking-[0.2em] text-gray-500">Scoring Model</p>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-sm text-gray-400">Baseline</p>
                <p className="mt-1 text-lg text-white">{scoring.baseline}</p>
                <p className="mt-1 text-xs text-gray-500">New accounts start at {scoring.new_account_score || 100}</p>
              </div>
              <div>
                <p className="text-sm text-gray-400">Raises score</p>
                <p className="mt-1 text-sm text-gray-200">{(scoring.raises || []).join(', ')}</p>
              </div>
              <div>
                <p className="text-sm text-gray-400">Lowers score</p>
                <p className="mt-1 text-sm text-gray-200">{(scoring.lowers || []).join(', ')}</p>
              </div>
            </div>
            {scoring.manual_override && (
              <p className="mt-4 rounded-lg border border-[#0070f3]/20 bg-[#0070f3]/5 px-3 py-2 text-sm text-[#b9d8ff]">
                {scoring.manual_override}
              </p>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
