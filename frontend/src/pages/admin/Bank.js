import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { DollarSign, FileUp, Loader2, Wallet } from 'lucide-react';
import { Layout } from '../../components/Layout';
import { adminAPI } from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../../components/ui/select';

export default function AdminBank() {
  const [summary, setSummary] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [completingWithdrawalId, setCompletingWithdrawalId] = useState(null);
  const [adjustUserId, setAdjustUserId] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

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

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setError('');
    try {
      const { data } = await adminAPI.uploadRoyaltyReport(selectedFile);
      setResult(data);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to process royalty report.');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSample = async (shouldDownload = false) => {
    setLoadingSample(true);
    setError('');
    try {
      const { data, headers } = await adminAPI.getRoyaltyReportSample();
      const contentType = headers['content-type'] || 'text/csv';
      const file = new File([data], 'jaxon_fake_earnings_report.csv', { type: contentType });
      setSelectedFile(file);

      if (shouldDownload) {
        const url = window.URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load the sample royalty report.');
    } finally {
      setLoadingSample(false);
    }
  };

  const handleCompleteWithdrawal = async (withdrawalId) => {
    setCompletingWithdrawalId(withdrawalId);
    setError('');
    try {
      await adminAPI.completeWithdrawal(withdrawalId);
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to mark payout as completed.');
    } finally {
      setCompletingWithdrawalId(null);
    }
  };

  const handleAdjustment = async () => {
    const amount = parseFloat(adjustAmount);
    setError('');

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
      await adminAPI.adjustEarnings({
        target_user_id: adjustUserId,
        amount,
        reason: adjustReason.trim(),
      });
      setAdjustAmount('');
      setAdjustReason('');
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to apply earnings adjustment.');
    } finally {
      setAdjusting(false);
    }
  };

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
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-white/10 bg-surface p-6"
            >
              <h2 className="font-unbounded text-lg text-white mb-2">Royalty Importer</h2>
              <p className="text-sm text-gray-400 mb-5">
                Drop Too Lost/Distributor CSV here to process royalties.
              </p>
              <div className="mb-5 flex flex-col sm:flex-row gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleLoadSample(false)}
                  disabled={loadingSample || uploading}
                  className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                >
                  {loadingSample ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Loading Test CSV...
                    </>
                  ) : (
                    'Use Test Earnings Report'
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleLoadSample(true)}
                  disabled={loadingSample || uploading}
                  className="border-white/10 bg-surface-elevated text-white hover:bg-white/5"
                >
                  Download Test CSV
                </Button>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border-2 border-dashed border-white/10 bg-surface-elevated px-6 py-12 text-center hover:border-[#0070f3]/40 transition-colors"
              >
                <FileUp className="w-10 h-10 text-[#0070f3] mx-auto mb-4" />
                <p className="text-white font-medium">
                  {selectedFile ? selectedFile.name : 'Select royalty CSV'}
                </p>
                <p className="text-xs text-gray-500 mt-2">
                  ISRC and Net Amount columns will be matched into user balances automatically.
                </p>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="hidden"
              />

              {error && (
                <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              <div className="mt-5 flex flex-col sm:flex-row gap-3">
                <Button
                  type="button"
                  onClick={handleUpload}
                  disabled={!selectedFile || uploading}
                  className="bg-emerald-500 hover:bg-emerald-600 text-white"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <FileUp className="w-4 h-4 mr-2" />
                      Process Report
                    </>
                  )}
                </Button>
              </div>

              <p className="mt-4 text-xs text-gray-500">
                The test earnings report uses placeholder ISRC and UPC values. Swap those for a real release tied to `jaxon@therecordbase.com` before processing if you want the import to credit Jaxon.
              </p>

              {result && (
                <div className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-4 text-sm text-emerald-200">
                  Processed {result.imported_rows} lines. Total Paid Out: ${Number(result.total_amount || 0).toFixed(2)}. Users Updated: {result.users_updated || 0}.
                </div>
              )}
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
