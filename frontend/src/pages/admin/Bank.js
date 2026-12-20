import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { DollarSign, FileUp, Loader2, Upload, Wallet } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { useAuth } from '../../contexts/AuthContext';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../../components/ui/select';

export default function AdminBank() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [completingWithdrawalId, setCompletingWithdrawalId] = useState(null);
  const [updatingWithdrawalId, setUpdatingWithdrawalId] = useState(null);
  const [adjustUserId, setAdjustUserId] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);
  const [bulkAmounts, setBulkAmounts] = useState({});
  const [bulkReason, setBulkReason] = useState('Royalty balance entry');
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkAdjusting, setBulkAdjusting] = useState(false);
  const [earningsCsvFile, setEarningsCsvFile] = useState(null);
  const [earningsImporting, setEarningsImporting] = useState(false);
  const [earningsImportResult, setEarningsImportResult] = useState(null);
  const [earningsMappings, setEarningsMappings] = useState({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    loadSummary();
  }, []);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const { data } = await adminAPI.getBankSummary();
      setSummary(data);
    } catch (err) {
      console.error('Failed to load admin bank summary:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteWithdrawal = async (withdrawalId) => {
    setCompletingWithdrawalId(withdrawalId);
    setError('');
    setSuccess('');
    try {
      await adminAPI.completeWithdrawal(withdrawalId);
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to mark payout as completed.');
    } finally {
      setCompletingWithdrawalId(null);
    }
  };

  const handleWithdrawalStatus = async (withdrawalId, status) => {
    const reason = status === 'processing' ? '' : window.prompt(`Reason for marking this payout ${status}:`)?.trim();
    if (status !== 'processing' && reason === undefined) return;
    setUpdatingWithdrawalId(withdrawalId);
    setError('');
    setSuccess('');
    try {
      const { data } = await adminAPI.updateWithdrawalStatus(withdrawalId, { status, reason: reason || null });
      setSuccess(`${data?.message || 'Payout status updated'}. The user was notified.`);
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update payout status.');
    } finally {
      setUpdatingWithdrawalId(null);
    }
  };

  const handleAdjustment = async () => {
    const amount = parseFloat(adjustAmount);
    setError('');
    setSuccess('');

    if (!adjustUserId) {
      setError('Please choose the account you want to adjust.');
      return;
    }
    if (Number.isNaN(amount) || amount === 0) {
      setError('Enter a positive or negative amount for the adjustment.');
      return;
    }
    if (!adjustReason.trim()) {
      setError('Please include a reason for the earnings adjustment.');
      return;
    }

    setAdjusting(true);
    try {
      const { data } = await adminAPI.adjustEarnings({
        target_user_id: adjustUserId,
        amount,
        reason: adjustReason.trim(),
      });
      setAdjustAmount('');
      setAdjustReason('');
      setSuccess(data?.message || 'Earnings adjustment applied and artist notified.');
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to apply earnings adjustment.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleRoyaltyReset = async () => {
    const account = (summary?.adjustable_users || []).find((item) => item.id === adjustUserId);
    if (!account) {
      setError('Choose an artist account first.');
      return;
    }
    const reason = window.prompt(`Reason for resetting ${account.email || account.name}'s Bank balance and artist-visible royalty history:`)?.trim();
    if (!reason) return;
    const confirmation = window.prompt(`Type ${account.email} to confirm this royalty reset:`)?.trim();
    if (confirmation !== account.email) return;
    setResetting(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await adminAPI.resetArtistRoyalties({ target_user_id: account.id, reason });
      setSuccess(data?.message || 'Artist royalties reset.');
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to reset artist royalties.');
    } finally {
      setResetting(false);
    }
  };

  const handleResetAllRoyalties = async () => {
    setError('');
    setSuccess('');
    let accountCount;
    try {
      const { data } = await adminAPI.getResetAllArtistRoyaltiesPreview();
      accountCount = Number(data?.account_count || 0);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not count artist accounts. No reset was started.');
      return;
    }
    if (!accountCount) {
      setSuccess('There are no artist accounts to reset.');
      return;
    }
    const reason = window.prompt(`Reason for resetting all ${accountCount} artist Bank accounts:`)?.trim();
    if (!reason) return;
    const confirmation = window.prompt(`This will zero balances and clear prior royalty entries from the active Bank view for ${accountCount} artist accounts. Type RESET ALL ARTIST ROYALTIES to continue:`)?.trim();
    if (confirmation !== 'RESET ALL ARTIST ROYALTIES') return;
    setResettingAll(true);
    try {
      const { data } = await adminAPI.resetAllArtistRoyalties({
        reason,
        confirmation,
        batch_id: window.crypto.randomUUID(),
      });
      if (data?.failed_count) {
        setError(`${data.message}. Batch ${data.batch_id}; review the failed accounts before trying again.`);
      } else {
        setSuccess(data?.message || 'All artist royalties reset.');
      }
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to reset all artist royalties.');
    } finally {
      setResettingAll(false);
    }
  };

  const handleBulkAdjustment = async () => {
    const entries = Object.entries(bulkAmounts)
      .map(([targetUserId, rawAmount]) => ({ targetUserId, amount: Number(rawAmount) }))
      .filter((entry) => Number.isFinite(entry.amount) && entry.amount !== 0);

    setError('');
    setSuccess('');
    if (!entries.length) {
      setError('Enter an amount for at least one account. Blank rows will be skipped.');
      return;
    }
    if (!bulkReason.trim()) {
      setError('Add a reason for these balance entries.');
      return;
    }

    setBulkAdjusting(true);
    const results = await Promise.allSettled(
      entries.map((entry) => adminAPI.adjustEarnings({
        target_user_id: entry.targetUserId,
        amount: entry.amount,
        reason: bulkReason.trim(),
      }))
    );
    const succeededIds = entries
      .filter((_entry, index) => results[index].status === 'fulfilled')
      .map((entry) => entry.targetUserId);
    const failedCount = results.length - succeededIds.length;

    if (succeededIds.length) {
      setBulkAmounts((current) => {
        const next = { ...current };
        succeededIds.forEach((userId) => delete next[userId]);
        return next;
      });
      setSuccess(`${succeededIds.length} balance ${succeededIds.length === 1 ? 'entry was' : 'entries were'} applied and users were notified.`);
      await loadSummary();
    }
    if (failedCount) {
      const firstFailure = results.find((result) => result.status === 'rejected');
      setError(`${failedCount} ${failedCount === 1 ? 'entry' : 'entries'} failed. ${firstFailure?.reason?.response?.data?.detail || 'Review the remaining rows and try again.'}`);
    }
    setBulkAdjusting(false);
  };

  const handleEarningsCsvUpload = async () => {
    if (!earningsCsvFile) return;
    setEarningsImporting(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await adminAPI.uploadRoyaltyReport(earningsCsvFile, earningsMappings);
      setEarningsImportResult(data);
      setSuccess(data?.skipped_rows ? '' : (data?.message || 'Earnings CSV imported and Bank balances updated.'));
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to import the earnings CSV.');
    } finally {
      setEarningsImporting(false);
    }
  };

  const adjustableUsers = summary?.adjustable_users || [];
  const normalizedBulkSearch = bulkSearch.trim().toLowerCase();
  const visibleBulkUsers = adjustableUsers.filter((account) => {
    if (!normalizedBulkSearch) return true;
    return [account.name, account.artist_name, account.label_name, account.email]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedBulkSearch));
  });
  const enteredBulkCount = Object.values(bulkAmounts)
    .filter((value) => Number.isFinite(Number(value)) && Number(value) !== 0)
    .length;

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <Wallet className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h1 className="font-unbounded text-2xl font-bold text-white">Bank</h1>
              <p className="text-gray-400 text-sm">
                Import royalty reports and monitor pending payout requests.
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <div className="space-y-8">
            {success && (
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                {success}
              </div>
            )}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-white/10 bg-surface p-6"
            >
              <h2 className="font-unbounded text-lg text-white mb-2">Monthly Earnings CSV</h2>
              <p className="text-sm text-gray-400">
                Upload the Artists Earning Summary CSV here. Files with <code>Release Artist</code> and <code>Total</code> update each matched artist's monthly Bank total.
              </p>
              <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
                <label className="rounded-lg border border-dashed border-white/15 bg-black/20 p-4 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.2em] text-gray-500">Earnings CSV</span>
                  <Input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => { setEarningsCsvFile(event.target.files?.[0] || null); setEarningsMappings({}); setEarningsImportResult(null); }}
                    className="bg-transparent border-white/10 text-white"
                  />
                  <span className="text-xs text-gray-500">The dated filename determines the monthly period. Re-uploading that month replaces the prior amount instead of duplicating it.</span>
                </label>
                <Button
                  onClick={handleEarningsCsvUpload}
                  disabled={!earningsCsvFile || earningsImporting}
                  className="bg-[#0070f3] text-white hover:bg-[#005fce]"
                >
                  {earningsImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  Import Earnings
                </Button>
              </div>
              {earningsImportResult && (
                <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-100">
                  <div className="flex items-center gap-2"><FileUp className="w-4 h-4" /><span>{earningsImportResult.period || 'Monthly period'} imported</span></div>
                  <p className="mt-2">{earningsImportResult.matched_rows || 0} {earningsImportResult.source_format === 'track_earning_summary' ? 'UPCs' : 'artists'} matched · ${Number(earningsImportResult.total_amount || 0).toFixed(2)} total · {earningsImportResult.users_updated || 0} balances updated</p>
                  {!!earningsImportResult.skipped_rows && <p className="mt-1 text-amber-200">{earningsImportResult.skipped_rows} track row(s) remain uncredited. Review the unmatched UPCs below and select an account only when you know the owner.</p>}
                  {earningsImportResult.artist_breakdown?.filter((entry) => entry.status === 'unmatched' || entry.status === 'ambiguous_release_owner').map((entry) => (
                    <div key={entry.upc || entry.artist_key} className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3">
                      <div className="min-w-48 flex-1">
                        <strong>{entry.upc ? `UPC ${entry.upc}` : entry.artist_name}</strong>
                        {entry.upc && <span className="ml-2 text-gray-300">{entry.release_title || entry.artist_name}</span>}
                        <span className="ml-2 text-gray-400">{entry.row_count} tracks · ${Number(entry.amount || 0).toFixed(2)}</span>
                        {entry.status === 'ambiguous_release_owner' && <span className="ml-2 text-amber-200">Multiple release owners</span>}
                      </div>
                      <select
                        aria-label={`Account for ${entry.upc || entry.artist_name}`}
                        className="min-w-64 rounded border border-white/20 bg-[#111827] px-3 py-2 text-white"
                        value={earningsMappings[entry.upc || entry.artist_key] || ''}
                        onChange={(event) => setEarningsMappings((current) => ({ ...current, [entry.upc || entry.artist_key]: event.target.value }))}
                      >
                        <option value="">Select account</option>
                        {adjustableUsers.map((account) => <option key={account.id} value={account.id}>{account.artist_name || account.name || account.label_name || account.email} · {account.email}</option>)}
                      </select>
                    </div>
                  ))}
                  {earningsImportResult.skipped_rows > 0 && Object.values(earningsMappings).some(Boolean) && (
                    <Button className="mt-4 bg-[#0070f3] text-white" disabled={earningsImporting || !earningsCsvFile} onClick={handleEarningsCsvUpload}>
                      Reimport with selected accounts
                    </Button>
                  )}
                </div>
              )}
              <div className="mt-4">
                <Link to="/admin/boardroom" className="text-sm text-blue-300 hover:text-blue-200">
                  Open other Boardroom tools →
                </Link>
              </div>
            </motion.div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
                    <DollarSign className="w-5 h-5 text-[#0070f3]" />
                  </div>
                  <div>
                    <p className="text-gray-400 text-sm">Total Platform Balance</p>
                    <p className="font-unbounded text-3xl text-white">${Number(summary?.total_platform_balance || 0).toFixed(2)}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-surface p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
                    <Wallet className="w-5 h-5 text-amber-300" />
                  </div>
                  <div>
                    <p className="text-gray-400 text-sm">Pending Payout Requests</p>
                    <p className="font-unbounded text-3xl text-white">{summary?.pending_count || 0}</p>
                  </div>
                </div>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-white/10 bg-surface p-6"
            >
              <h2 className="font-unbounded text-lg text-white mb-2">Manage Artist Earnings</h2>
              <p className="text-sm text-gray-400 mb-5">
                Internal-only clawbacks and manual adjustments for royalty corrections, unauthorized releases, or import fixes.
              </p>

              <div className="grid lg:grid-cols-3 gap-4">
                <div>
                  <Label className="text-gray-300">Artist Account</Label>
                  <Select value={adjustUserId} onValueChange={setAdjustUserId}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white">
                      <SelectValue placeholder="Select account" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {(summary?.adjustable_users || []).map((account) => (
                        <SelectItem key={account.id} value={account.id} className="text-white">
                          {(account.name || account.artist_name || account.label_name || account.email)} ({account.email})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-gray-300">Adjustment Amount</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    placeholder="-25.00 or 10.00"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>

                <div>
                  <Label className="text-gray-300">Reason</Label>
                  <Input
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder="Unauthorized release, clawback, import fix..."
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
              </div>

              <Button
                type="button"
                onClick={handleAdjustment}
                disabled={adjusting || !(summary?.adjustable_users || []).length}
                className="mt-5 bg-amber-500 hover:bg-amber-600 text-white"
              >
                {adjusting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Applying...
                  </>
                ) : (
                  'Apply Earnings Adjustment'
                )}
              </Button>
              {user?.role === 'owner' && (
                <div className="mt-6 border-t border-white/10 pt-5">
                  <p className="text-sm text-gray-400">For documented accounting corrections only: reset the selected artist's Bank balances to $0 and clear prior royalty entries from their active Bank view. Audit records remain available to staff. Pending payouts block a reset.</p>
                  <Button type="button" onClick={handleRoyaltyReset} disabled={!adjustUserId || resetting} className="mt-3 bg-red-700 text-white hover:bg-red-600">
                    {resetting ? 'Resetting...' : 'Reset Artist Royalties'}
                  </Button>
                  <Button type="button" onClick={handleResetAllRoyalties} disabled={resettingAll || resetting} className="mt-3 ml-0 sm:ml-3 bg-red-950 text-white hover:bg-red-900">
                    {resettingAll ? 'Resetting All...' : 'Reset All Artist Royalties'}
                  </Button>
                </div>
              )}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-white/10 bg-surface p-6"
            >
              <h2 className="font-unbounded text-lg text-white mb-2">Enter Earnings for Multiple Accounts</h2>
              <p className="text-sm text-gray-400 mb-5">
                Enter credits or corrections for everyone in one place. Blank rows are skipped; every submitted row keeps its own transaction record and sends that user a balance email.
              </p>

              <div className="grid gap-4 md:grid-cols-2 mb-5">
                <div>
                  <Label className="text-gray-300">Search accounts</Label>
                  <Input
                    value={bulkSearch}
                    onChange={(event) => setBulkSearch(event.target.value)}
                    placeholder="Name, artist, label, or email"
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
                <div>
                  <Label className="text-gray-300">Reason for these entries</Label>
                  <Input
                    value={bulkReason}
                    onChange={(event) => setBulkReason(event.target.value)}
                    placeholder="July royalties, catalog correction..."
                    className="mt-1 bg-surface-elevated border-white/10 text-white"
                  />
                </div>
              </div>

              <div className="max-h-[520px] overflow-y-auto rounded-lg border border-white/10">
                <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_140px_140px] gap-3 border-b border-white/10 bg-black px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  <span>Account</span>
                  <span>Current balance</span>
                  <span>Amount to add</span>
                </div>
                {visibleBulkUsers.length ? visibleBulkUsers.map((account) => {
                  const accountName = account.name || account.artist_name || account.label_name || account.email;
                  const currentBalance = Number(account.bank_balance ?? account.wallet_balance ?? 0);
                  return (
                    <div key={account.id} className="grid grid-cols-[minmax(0,1fr)_140px_140px] items-center gap-3 border-b border-white/5 px-4 py-3 last:border-b-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{accountName}</p>
                        <p className="truncate text-xs text-gray-500">{account.email}</p>
                      </div>
                      <p className="text-sm text-gray-300">${currentBalance.toFixed(2)}</p>
                      <Input
                        type="number"
                        step="0.01"
                        value={bulkAmounts[account.id] ?? ''}
                        onChange={(event) => setBulkAmounts((current) => ({ ...current, [account.id]: event.target.value }))}
                        placeholder="0.00"
                        aria-label={`Balance entry for ${accountName}`}
                        className="h-9 bg-surface-elevated border-white/10 text-white"
                      />
                    </div>
                  );
                }) : (
                  <div className="px-4 py-10 text-center text-sm text-gray-500">No matching accounts.</div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-gray-400">{enteredBulkCount} {enteredBulkCount === 1 ? 'account' : 'accounts'} ready</p>
                <Button
                  type="button"
                  onClick={handleBulkAdjustment}
                  disabled={bulkAdjusting || enteredBulkCount === 0}
                  className="bg-emerald-500 hover:bg-emerald-600 text-white"
                >
                  {bulkAdjusting ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Applying entries...</>
                  ) : (
                    `Apply ${enteredBulkCount || ''} ${enteredBulkCount === 1 ? 'Entry' : 'Entries'}`.trim()
                  )}
                </Button>
              </div>
            </motion.div>

            <div className="rounded-xl border border-white/10 bg-surface overflow-hidden">
              <div className="px-6 py-4 border-b border-white/10">
                <h2 className="font-unbounded text-lg text-white">Payout Requests</h2>
                <p className="text-sm text-gray-400 mt-1">Users who clicked Request Payout will appear here.</p>
              </div>
              {(summary?.pending_withdrawals || []).length === 0 ? (
                <div className="px-6 py-16 text-center text-gray-400">No pending payout requests.</div>
              ) : (
                <div className="divide-y divide-white/5">
                  {summary.pending_withdrawals.map((withdrawal) => (
                    <div key={withdrawal.id} className="px-6 py-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                      <div>
                        <p className="text-white font-medium">${Number(withdrawal.amount || 0).toFixed(2)}</p>
                        <p className="text-sm text-gray-300">{withdrawal.user_name || 'Unknown user'} • {withdrawal.user_email || 'No email'}</p>
                        <p className="text-sm text-gray-400">{withdrawal.payment_method}</p>
                        <p className="text-xs text-gray-500 mt-1">{withdrawal.payment_details}</p>
                      </div>
                      <div className="flex flex-col items-start md:items-end gap-3">
                        <div className="text-right text-sm">
                          <p className="text-amber-300 capitalize">{withdrawal.status}</p>
                          <p className="text-gray-500">{new Date(withdrawal.created_at).toLocaleString()}</p>
                        </div>
                        <Button
                          type="button"
                          onClick={() => handleCompleteWithdrawal(withdrawal.id)}
                          disabled={completingWithdrawalId === withdrawal.id}
                          className="bg-emerald-500 hover:bg-emerald-600 text-white"
                        >
                          {completingWithdrawalId === withdrawal.id ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            'Mark Paid + Email'
                          )}
                        </Button>
                        <Select
                          value=""
                          onValueChange={(status) => handleWithdrawalStatus(withdrawal.id, status)}
                          disabled={updatingWithdrawalId === withdrawal.id}
                        >
                          <SelectTrigger className="w-52 border-white/10 bg-black text-white">
                            <SelectValue placeholder={updatingWithdrawalId === withdrawal.id ? 'Updating...' : 'Other status + email'} />
                          </SelectTrigger>
                          <SelectContent className="border-white/10 bg-surface text-white">
                            <SelectItem value="processing">Processing</SelectItem>
                            <SelectItem value="failed">Failed</SelectItem>
                            <SelectItem value="returned">Returned</SelectItem>
                            <SelectItem value="canceled">Canceled</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
