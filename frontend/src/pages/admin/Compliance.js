import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Clock3, FileText, Loader2, Scale, Shield, Trash2, Users2 } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const statusBadge = (status) => {
  const normalized = (status || '').toLowerCase();
  if (['verified', 'good_standing', 'approved'].includes(normalized)) return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
  if (['pending', 'warning', 'needs_more_info'].includes(normalized)) return 'border-amber-500/30 bg-amber-500/10 text-amber-200';
  return 'border-red-500/30 bg-red-500/10 text-red-200';
};

export default function AdminCompliance() {
  const [activeTab, setActiveTab] = useState('tax');
  const [items, setItems] = useState([]);
  const [enforcement, setEnforcement] = useState({ items: [], appeals: [], summary: {} });
  const [evidencePack, setEvidencePack] = useState(null);
  const [loading, setLoading] = useState(true);
  const [enforcementLoading, setEnforcementLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [verifyingId, setVerifyingId] = useState(null);
  const [appealActionId, setAppealActionId] = useState('');
  const [strikeActionId, setStrikeActionId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadQueue();
  }, []);

  useEffect(() => {
    if (activeTab === 'enforcement' || activeTab === 'appeals') {
      loadEnforcement();
    }
  }, [activeTab]);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getComplianceQueue();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load compliance queue.');
    } finally {
      setLoading(false);
    }
  };

  const loadEnforcement = async () => {
    setEnforcementLoading(true);
    try {
      const { data } = await adminAPI.getComplianceEnforcement();
      setEnforcement({
        items: Array.isArray(data?.items) ? data.items : [],
        appeals: Array.isArray(data?.appeals) ? data.appeals : [],
        summary: data?.summary || {},
      });
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load enforcement data.');
    } finally {
      setEnforcementLoading(false);
    }
  };

  const handleVerify = async (item) => {
    if (!item?.id) return;
    setVerifyingId(item.id);
    setError('');
    try {
      await adminAPI.verifyCompliance(item.id);
      await loadQueue();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to verify compliance status.');
    } finally {
      setVerifyingId(null);
    }
  };

  const loadEvidencePack = async (userId) => {
    setError('');
    setEvidencePack(null);
    try {
      const { data } = await adminAPI.getComplianceEvidencePack(userId);
      setEvidencePack(data || null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load evidence pack.');
    }
  };

  const updateAppeal = async (appealId, status) => {
    const notes = window.prompt(`Notes for ${status.replace(/_/g, ' ')} appeal:`);
    if (notes === null) return;
    setAppealActionId(appealId);
    setError('');
    try {
      await adminAPI.updateRightsAppeal(appealId, { status, admin_notes: notes });
      await loadEnforcement();
      if (evidencePack?.owner?.id) {
        await loadEvidencePack(evidencePack.owner.id);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update rights appeal.');
    } finally {
      setAppealActionId('');
    }
  };

  const removeStrike = async (strike) => {
    if (!strike?.id) return;
    const reason = window.prompt(`Why are you removing ${strike.category_label || 'this policy'} strike ${strike.strike_number || ''}?`);
    if (reason === null) return;
    if (!reason.trim()) {
      setError('A removal reason is required.');
      return;
    }
    if (!window.confirm('Remove this strike from the account standing record?')) return;
    setStrikeActionId(strike.id);
    setError('');
    try {
      await adminAPI.removeRiskStrike(strike.id, { reason });
      await loadEnforcement();
      if (evidencePack?.owner?.id) {
        await loadEvidencePack(evidencePack.owner.id);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove policy strike.');
    } finally {
      setStrikeActionId('');
    }
  };

  const statusCounts = items.reduce((acc, item) => {
    const status = (item.compliance_status || 'PENDING').toUpperCase();
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  const visibleFilteredItems = useMemo(() => {
    const visibleItems = items.filter((item) => (item.compliance_status || '').toUpperCase() !== 'VERIFIED');
    const query = search.trim().toLowerCase();
    if (!query) return visibleItems;
    return visibleItems.filter((item) => [item.name, item.email, item.role, item.plan, item.compliance_status]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query)));
  }, [items, search]);

  const enforcementItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return enforcement.items;
    return enforcement.items.filter((item) => [item.owner?.name, item.owner?.email, item.standing?.label]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query)));
  }, [enforcement.items, search]);

  const pendingAppeals = enforcement.appeals.filter((appeal) => appeal.status === 'pending');

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/15 flex items-center justify-center">
                <Shield className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h1 className="font-unbounded text-2xl font-bold text-white">Compliance</h1>
                <p className="text-gray-400 text-sm">Tax verification, enforcement timeline, evidence packs, and rights appeals.</p>
              </div>
            </div>
            <div className="flex rounded-xl border border-white/10 bg-surface p-1">
              {[
                ['tax', 'Tax Queue'],
                ['enforcement', 'Enforcement'],
                ['appeals', 'Appeals'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`rounded-lg px-4 py-2 text-sm ${activeTab === key ? 'bg-white text-black' : 'text-gray-300 hover:bg-white/5'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="relative mb-6">
          <Users2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search accounts, emails, plan, or status..."
            className="pl-10 bg-surface border-white/10 text-white"
          />
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {activeTab === 'tax' && (
          <div className="grid lg:grid-cols-[1fr_360px] gap-6">
            <div>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                <StatCard label="Uploaded" value={items.length} />
                <StatCard label="Pending" value={statusCounts.PENDING || 0} tone="amber" />
                <StatCard label="Verified" value={statusCounts.VERIFIED || 0} tone="emerald" />
              </div>
              {loading ? (
                <LoadingState />
              ) : (
                <div className="space-y-4">
                  {visibleFilteredItems.length === 0 ? (
                    <EmptyState text="No pending tax documents found. Verified items are kept in the Owner Area." />
                  ) : visibleFilteredItems.map((item) => {
                    const verified = (item.compliance_status || '').toUpperCase() === 'VERIFIED';
                    return (
                      <motion.div key={item.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-white/10 bg-surface p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                          <p className="text-white font-medium">{item.name || 'Unnamed user'}</p>
                          <p className="text-sm text-gray-400">{item.email || 'No email'} • {item.plan || 'artist'} • {item.role || 'artist'}</p>
                          <div className="mt-3 flex items-center gap-2 text-xs">
                            <span className={`px-2.5 py-1 rounded-full border ${statusBadge(item.compliance_status)}`}>
                              {(item.compliance_status || 'PENDING').toUpperCase()}
                            </span>
                            <span className="text-gray-300">{(item.compliance_form_type || 'Form type not recorded').toUpperCase()}</span>
                            <span className="text-gray-500">{item.compliance_uploaded_at ? `Uploaded ${formatDate(item.compliance_uploaded_at)}` : 'No upload timestamp'}</span>
                          </div>
                        </div>
                        <Button type="button" onClick={() => handleVerify(item)} disabled={verifyingId === item.id || verified} className="bg-emerald-500 hover:bg-emerald-600 text-white">
                          {verifyingId === item.id ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Verifying...</> : <><CheckCircle2 className="w-4 h-4 mr-2" /> Mark Verified</>}
                        </Button>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
            <SideNote title="Owner-Only Documents" text="Tax forms are verified here, but the actual document can only be opened from the Owner Area." />
          </div>
        )}

        {activeTab === 'enforcement' && (
          <div className="grid xl:grid-cols-[0.9fr_1.1fr] gap-6">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <StatCard label="Accounts" value={enforcement.summary.accounts || 0} />
                <StatCard label="Total strikes" value={enforcement.summary.total_strikes || 0} tone="amber" />
                <StatCard label="Restricted" value={enforcement.summary.restricted || 0} tone="red" />
                <StatCard label="Open appeals" value={enforcement.summary.open_appeals || 0} tone="blue" />
              </div>
              {enforcementLoading ? <LoadingState /> : enforcementItems.length === 0 ? <EmptyState text="No enforcement accounts found." /> : enforcementItems.map((item) => (
                <div key={item.owner?.id} className="rounded-xl border border-white/10 bg-surface p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-white font-medium">{item.owner?.name || item.owner?.email || 'Unnamed account'}</p>
                      <p className="text-sm text-gray-400">{item.owner?.email || 'No email'}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className={`rounded-full border px-2.5 py-1 text-xs ${statusBadge(item.standing?.status)}`}>{item.standing?.label}</span>
                        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-gray-300">{item.strike_count} strikes</span>
                        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-gray-300">{item.pending_appeals} open appeals</span>
                      </div>
                    </div>
                    <Button type="button" onClick={() => loadEvidencePack(item.owner?.id)} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                      Evidence Pack
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <EvidencePackPanel evidencePack={evidencePack} onUpdateAppeal={updateAppeal} onRemoveStrike={removeStrike} appealActionId={appealActionId} strikeActionId={strikeActionId} />
          </div>
        )}

        {activeTab === 'appeals' && (
          <div className="grid lg:grid-cols-2 gap-6">
            {(pendingAppeals.length ? pendingAppeals : enforcement.appeals).map((appeal) => (
              <div key={appeal.id} className="rounded-xl border border-white/10 bg-surface p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-white font-medium">{appeal.release?.title || appeal.release_id || 'Account rights appeal'}</p>
                    <p className="text-sm text-gray-400">{appeal.user_name || appeal.user_email} • {formatDate(appeal.created_at)}</p>
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-xs capitalize ${statusBadge(appeal.status)}`}>{(appeal.status || 'pending').replace(/_/g, ' ')}</span>
                </div>
                <p className="mt-4 text-sm text-gray-300">{appeal.reason}</p>
                {appeal.evidence_summary && <p className="mt-3 text-sm text-gray-400">{appeal.evidence_summary}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {['approved', 'needs_more_info', 'rejected'].map((status) => (
                    <Button key={status} type="button" onClick={() => updateAppeal(appeal.id, status)} disabled={appealActionId === appeal.id} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                      {appealActionId === appeal.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      {status.replace(/_/g, ' ')}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
            {enforcement.appeals.length === 0 && <EmptyState text="No rights appeals have been submitted yet." />}
          </div>
        )}
      </div>
    </Layout>
  );
}

function StatCard({ label, value, tone = 'white' }) {
  const color = tone === 'amber' ? 'text-amber-300' : tone === 'emerald' ? 'text-emerald-300' : tone === 'red' ? 'text-red-300' : tone === 'blue' ? 'text-[#66a8ff]' : 'text-white';
  return (
    <div className="rounded-xl border border-white/10 bg-surface p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">{label}</p>
      <p className={`font-unbounded text-2xl ${color}`}>{value}</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center py-20">
      <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
    </div>
  );
}

function EmptyState({ text }) {
  return <div className="rounded-xl border border-white/10 bg-surface p-8 text-center text-gray-400">{text}</div>;
}

function SideNote({ title, text }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-5 h-fit">
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
        <h2 className="font-unbounded text-lg text-white">{title}</h2>
        <p className="mt-2 text-sm text-gray-300">{text}</p>
      </div>
    </div>
  );
}

function EvidencePackPanel({ evidencePack, onUpdateAppeal, onRemoveStrike, appealActionId, strikeActionId }) {
  if (!evidencePack) {
    return (
      <div className="rounded-2xl border border-white/10 bg-surface p-6 h-fit">
        <h2 className="font-unbounded text-lg text-white">Evidence Pack</h2>
        <p className="mt-2 text-sm text-gray-400">Open an account to review strikes, release history, legal acceptance, fees, and timeline events in one place.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-surface p-6 h-fit max-h-[78vh] overflow-y-auto">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-unbounded text-lg text-white">{evidencePack.owner?.name || evidencePack.owner?.email}</h2>
          <p className="text-sm text-gray-400">{evidencePack.owner?.email}</p>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-xs ${statusBadge(evidencePack.standing?.status)}`}>{evidencePack.standing?.label}</span>
      </div>

      <div className="grid grid-cols-3 gap-3 mt-5">
        <MiniStat label="Releases" value={evidencePack.release_summary?.total || 0} />
        <MiniStat label="Rejected" value={evidencePack.release_summary?.rejected || 0} />
        <MiniStat label="Flagged" value={evidencePack.release_summary?.flagged || 0} />
      </div>

      <EvidenceSection title="Policy Strikes" icon={<AlertTriangle className="w-4 h-4" />}>
        {(evidencePack.strikes || []).length === 0 ? <p className="text-sm text-gray-500">No active strikes.</p> : evidencePack.strikes.map((strike) => (
          <div key={strike.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-white font-medium">{strike.category_label || 'Policy'} strike {strike.strike_number || ''}</p>
                <p className="mt-1 text-xs text-gray-500">{formatDate(strike.created_at)} • {strike.action_label || 'Warning'}</p>
              </div>
              <span className={`rounded-full border px-2 py-1 text-xs ${statusBadge(Number(strike.strike_number || 1) >= 2 ? 'restricted' : 'warning')}`}>
                {strike.ban_days ? `${strike.ban_days} day ban` : 'warning'}
              </span>
            </div>
            <p className="text-sm text-gray-400 mt-3">{strike.reason || 'No reason recorded.'}</p>
            {Number(strike.fee_amount || 0) > 0 && <p className="mt-2 text-sm text-red-200">${Number(strike.fee_amount || 0).toFixed(2)} fee applied</p>}
            <Button type="button" size="sm" onClick={() => onRemoveStrike(strike)} disabled={strikeActionId === strike.id} variant="outline" className="mt-3 border-red-500/30 text-red-200 hover:bg-red-500/10">
              {strikeActionId === strike.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
              Remove Strike
            </Button>
          </div>
        ))}
      </EvidenceSection>

      <EvidenceSection title="Rights Appeals" icon={<Scale className="w-4 h-4" />}>
        {(evidencePack.rights_appeals || []).length === 0 ? <p className="text-sm text-gray-500">No appeals.</p> : evidencePack.rights_appeals.map((appeal) => (
          <div key={appeal.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-white font-medium">{appeal.release?.title || appeal.release_id || 'Account appeal'}</p>
              <span className={`rounded-full border px-2 py-1 text-xs capitalize ${statusBadge(appeal.status)}`}>{(appeal.status || 'pending').replace(/_/g, ' ')}</span>
            </div>
            <p className="text-sm text-gray-400 mt-2">{appeal.reason}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {['approved', 'needs_more_info', 'rejected'].map((status) => (
                <Button key={status} type="button" size="sm" onClick={() => onUpdateAppeal(appeal.id, status)} disabled={appealActionId === appeal.id} variant="outline" className="border-white/10 text-white hover:bg-white/5">
                  {status.replace(/_/g, ' ')}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </EvidenceSection>

      <EvidenceSection title="Timeline" icon={<Clock3 className="w-4 h-4" />}>
        {(evidencePack.timeline || []).slice(0, 20).map((event) => (
          <div key={event.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
            <p className="text-white font-medium">{event.title}</p>
            {event.body && <p className="text-sm text-gray-400 mt-1">{event.body}</p>}
            <p className="text-xs text-gray-500 mt-2">{formatDate(event.occurred_at)}</p>
          </div>
        ))}
      </EvidenceSection>

      <EvidenceSection title="Policy History" icon={<FileText className="w-4 h-4" />}>
        {(evidencePack.policy_history || []).slice(0, 10).map((item) => (
          <div key={item.id || item.accepted_at} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
            <p className="text-white text-sm">{item.accepted_terms || 'Terms accepted'}</p>
            <p className="text-xs text-gray-500">{formatDate(item.accepted_at)}</p>
          </div>
        ))}
      </EvidenceSection>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="rounded-lg border border-white/10 bg-surface-elevated p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="font-unbounded text-lg text-white">{value}</p>
    </div>
  );
}

function EvidenceSection({ title, icon, children }) {
  return (
    <section className="mt-6">
      <div className="flex items-center gap-2 mb-3 text-gray-300">
        {icon}
        <h3 className="font-unbounded text-sm text-white">{title}</h3>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
