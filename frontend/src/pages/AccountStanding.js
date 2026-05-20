import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, FileText, Loader2, Scale, ShieldAlert } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { userAPI } from '../lib/api';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const standingStyles = {
  good_standing: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  final_warning: 'border-orange-500/30 bg-orange-500/10 text-orange-200',
  restricted: 'border-red-500/30 bg-red-500/10 text-red-200',
};

export default function AccountStanding() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [appeal, setAppeal] = useState({ release_id: '', reason: '', evidence_summary: '' });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const loadStanding = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await userAPI.getAccountStanding();
      setData(response.data || {});
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load account standing.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStanding();
  }, []);

  const standing = data?.standing || {};
  const strikeSummary = standing?.strike_summary || {};
  const latestStrike = strikeSummary?.latest;
  const timeline = useMemo(() => Array.isArray(data?.timeline) ? data.timeline : [], [data]);
  const policyHistory = Array.isArray(data?.policy_history) ? data.policy_history : [];
  const appeals = Array.isArray(data?.rights_appeals) ? data.rights_appeals : [];

  const submitAppeal = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    setError('');
    try {
      await userAPI.createRightsAppeal({
        release_id: appeal.release_id.trim() || undefined,
        reason: appeal.reason,
        evidence_summary: appeal.evidence_summary,
      });
      setAppeal({ release_id: '', reason: '', evidence_summary: '' });
      setMessage('Rights appeal submitted. Compliance will review it from the admin evidence pack.');
      await loadStanding();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not submit the appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white">Account Standing</h1>
          <p className="text-gray-400 mt-1">Review policy status, rights appeals, and the legal acceptance history on your account.</p>
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            {message}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <div className="grid xl:grid-cols-[0.9fr_1.1fr] gap-6">
            <div className="space-y-6">
              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-gray-400">Current status</p>
                    <h2 className="font-unbounded text-2xl text-white mt-2">{standing.label || 'Good standing'}</h2>
                    <p className="text-sm text-gray-300 mt-3">{standing.message}</p>
                  </div>
                  <div className={`rounded-lg border px-3 py-2 text-sm ${standingStyles[standing.status] || standingStyles.good_standing}`}>
                    {standing.status === 'good_standing' ? <CheckCircle2 className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <AlertTriangle className="w-5 h-5 text-amber-200" />
                  <h2 className="font-unbounded text-lg text-white">Strike Status</h2>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-xs text-gray-500">Total</p>
                    <p className="font-unbounded text-2xl text-white">{strikeSummary.total || 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-xs text-gray-500">Streaming</p>
                    <p className="font-unbounded text-2xl text-white">{strikeSummary.streaming_bots || 0}</p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                    <p className="text-xs text-gray-500">Rights</p>
                    <p className="font-unbounded text-2xl text-white">{strikeSummary.copyright_upload || 0}</p>
                  </div>
                </div>
                {latestStrike ? (
                  <div className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-100">
                    Latest: {latestStrike.category_label} strike {latestStrike.strike_number} on {formatDate(latestStrike.created_at)}
                  </div>
                ) : (
                  <div className="mt-4 rounded-lg border border-white/10 bg-surface-elevated p-4 text-sm text-gray-400">
                    No strikes are currently on file.
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <Scale className="w-5 h-5 text-[#66a8ff]" />
                  <h2 className="font-unbounded text-lg text-white">Rights Appeal</h2>
                </div>
                <form onSubmit={submitAppeal} className="space-y-4">
                  <Input
                    value={appeal.release_id}
                    onChange={(event) => setAppeal((current) => ({ ...current, release_id: event.target.value }))}
                    placeholder="Release ID, optional"
                    className="bg-surface-elevated border-white/10 text-white"
                  />
                  <textarea
                    value={appeal.reason}
                    onChange={(event) => setAppeal((current) => ({ ...current, reason: event.target.value }))}
                    placeholder="Explain what happened and why you believe you have rights."
                    className="w-full min-h-[120px] rounded-lg border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white outline-none focus:border-[#0070f3]"
                    required
                  />
                  <textarea
                    value={appeal.evidence_summary}
                    onChange={(event) => setAppeal((current) => ({ ...current, evidence_summary: event.target.value }))}
                    placeholder="List evidence you can provide, like beat licenses, stems, agreements, or purchase receipts."
                    className="w-full min-h-[90px] rounded-lg border border-white/10 bg-surface-elevated px-3 py-2 text-sm text-white outline-none focus:border-[#0070f3]"
                  />
                  <Button type="submit" disabled={submitting} className="bg-[#0070f3] hover:bg-[#328bf6] text-white">
                    {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...</> : 'Submit Appeal'}
                  </Button>
                </form>
              </section>
            </div>

            <div className="space-y-6">
              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <Clock3 className="w-5 h-5 text-white" />
                  <h2 className="font-unbounded text-lg text-white">Enforcement Timeline</h2>
                </div>
                <div className="space-y-3">
                  {timeline.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                      No compliance timeline events yet.
                    </div>
                  ) : timeline.slice(0, 12).map((event) => (
                    <div key={event.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-white font-medium">{event.title}</p>
                          {event.body && <p className="text-sm text-gray-400 mt-1">{event.body}</p>}
                        </div>
                        <span className="text-xs text-gray-500 whitespace-nowrap">{formatDate(event.occurred_at)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-5">
                  <FileText className="w-5 h-5 text-emerald-300" />
                  <h2 className="font-unbounded text-lg text-white">Policy Update History</h2>
                </div>
                <div className="space-y-3">
                  {policyHistory.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                      No accepted legal updates are recorded yet.
                    </div>
                  ) : policyHistory.slice(0, 8).map((item) => (
                    <div key={item.id || `${item.accepted_terms}:${item.accepted_at}`} className="rounded-lg border border-white/10 bg-surface-elevated px-4 py-3">
                      <p className="text-white font-medium">{item.accepted_terms || 'Terms accepted'}</p>
                      <p className="text-xs text-gray-500 mt-1">{formatDate(item.accepted_at)}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-white/10 bg-surface p-6">
                <h2 className="font-unbounded text-lg text-white mb-5">Appeal History</h2>
                <div className="space-y-3">
                  {appeals.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 bg-surface-elevated p-5 text-sm text-gray-400">
                      No rights appeals have been submitted.
                    </div>
                  ) : appeals.slice(0, 8).map((item) => (
                    <div key={item.id} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <div className="flex items-start justify-between gap-4">
                        <p className="text-white font-medium">{item.release?.title || item.release_id || 'Account appeal'}</p>
                        <span className="rounded-full border border-[#0070f3]/30 bg-[#0070f3]/10 px-2.5 py-1 text-xs text-[#66a8ff] capitalize">
                          {(item.status || 'pending').replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-sm text-gray-400 mt-2">{item.reason}</p>
                      {item.admin_notes && <p className="text-sm text-emerald-200 mt-2">{item.admin_notes}</p>}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
