import { useState, useEffect, useCallback } from 'react';
import { Layout } from '../components/Layout';
import { bankAPI, complianceAPI } from '../lib/api';
import TaxComplianceModule from '../components/TaxComplianceModule';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from '../components/ui/dialog';
import {
  Wallet, ArrowDownToLine, Loader2, Clock, CheckCircle2,
  XCircle, DollarSign, PiggyBank, Users, Upload, Download
} from 'lucide-react';
import { motion } from 'framer-motion';
import { getEntitlementPlan, isLabelTeamMember } from '../lib/entitlements';
import ManualReviewNotice from '../components/ManualReviewNotice';
import { isManualReviewActive } from '../lib/manualReview';

const payoutMethods = [
  { value: 'bank_transfer', label: 'Bank Transfer', hint: 'Use for direct deposit or ACH details.' },
  { value: 'venmo', label: 'Venmo', hint: 'Use your Venmo handle for a quick payout request.' },
  { value: 'cash_app', label: 'Cash App', hint: 'Use your Cash App tag if you prefer app-based payouts.' },
  { value: 'paypal', label: 'PayPal', hint: 'Use the email address of your enabled commercial PayPal account for USD payouts.' },
];
const DEFAULT_MINIMUM_PAYOUT_AMOUNT = 7;

const usagePlatforms = new Set(['spotify', 'deezer', 'meta', 'tiktok', 'apple music', 'shazam', 'other']);
const emptyBankTransferDetails = {
  account_holder_name: '',
  bank_name: '',
  account_type: 'checking',
  routing_number: '',
  account_number: '',
  confirm_account_number: '',
};

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function formatShortDate(value) {
  if (!value) return 'N/A';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
  return parsed.toLocaleDateString();
}

function formatLongDate(value) {
  if (!value) return 'N/A';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
  return parsed.toLocaleString();
}

function formatPlatformName(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return 'Imported usage';
  return normalized
    .split(' ')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function maskAccountNumber(value) {
  const digits = digitsOnly(value);
  if (!digits) return '';
  const last4 = digits.slice(-4);
  return `••••${last4}`;
}

function parseBankTransferDetails(value) {
  const raw = String(value || '').trim();
  if (!raw) return { ...emptyBankTransferDetails };

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const accountNumber = String(parsed.account_number || '').trim();
      return {
        account_holder_name: String(parsed.account_holder_name || '').trim(),
        bank_name: String(parsed.bank_name || '').trim(),
        account_type: String(parsed.account_type || 'checking').trim().toLowerCase() === 'savings' ? 'savings' : 'checking',
        routing_number: digitsOnly(parsed.routing_number || ''),
        account_number: digitsOnly(accountNumber),
        confirm_account_number: digitsOnly(accountNumber),
        legacy_raw: '',
      };
    }
  } catch (err) {
    return {
      ...emptyBankTransferDetails,
      legacy_raw: raw,
    };
  }

  return {
    ...emptyBankTransferDetails,
    legacy_raw: raw,
  };
}

function serializeBankTransferDetails(details) {
  return JSON.stringify({
    account_holder_name: String(details.account_holder_name || '').trim(),
    bank_name: String(details.bank_name || '').trim(),
    account_type: String(details.account_type || 'checking').trim().toLowerCase() === 'savings' ? 'savings' : 'checking',
    routing_number: digitsOnly(details.routing_number || ''),
    account_number: digitsOnly(details.account_number || ''),
  });
}

function formatSavedPayoutDetails(method, value) {
  if (method !== 'bank_transfer') return value;
  const parsed = parseBankTransferDetails(value);
  if (parsed.legacy_raw) return parsed.legacy_raw;

  const parts = [
    parsed.account_holder_name,
    parsed.bank_name,
    parsed.account_type ? `${parsed.account_type.charAt(0).toUpperCase()}${parsed.account_type.slice(1)}` : '',
    maskAccountNumber(parsed.account_number),
  ].filter(Boolean);
  return parts.join(' • ');
}

export default function Bank() {
  const { user, refreshUser } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [paymentDetails, setPaymentDetails] = useState('');
  const [bankTransferDetails, setBankTransferDetails] = useState(emptyBankTransferDetails);
  const [submitting, setSubmitting] = useState(false);
  const [savingPayoutProfile, setSavingPayoutProfile] = useState(false);
  const [error, setError] = useState('');
  const [payoutProfileFeedback, setPayoutProfileFeedback] = useState('');
  const [complianceFile, setComplianceFile] = useState(null);
  const [complianceFormType, setComplianceFormType] = useState('');
  const [complianceSubmitting, setComplianceSubmitting] = useState(false);
  const [complianceFeedback, setComplianceFeedback] = useState('');

  const canAccessBank = user?.role !== 'viewer';
  const manualReviewLocked = isManualReviewActive(user);
  const canSeePayoutAction = ['manager', 'label', 'enterprise'].includes(getEntitlementPlan(user))
    || isLabelTeamMember(user)
    || ['label_owner', 'label_manager'].includes(user?.role);
  const complianceStatus = (user?.compliance_status || (user?.w9_verified ? 'VERIFIED' : 'PENDING') || 'PENDING').toUpperCase();
  const canRequestPayout = Boolean(summary?.can_request_payout) && complianceStatus === 'VERIFIED' && canSeePayoutAction && !manualReviewLocked;
  const minimumPayoutAmount = Number(summary?.minimum_payout_amount || DEFAULT_MINIMUM_PAYOUT_AMOUNT);
  const availablePayoutBalance = Number(summary?.payout_available_balance ?? summary?.bank_balance ?? summary?.wallet_balance ?? 0);
  const overviewBalance = Number(summary?.bank_balance ?? summary?.wallet_balance ?? 0);
  const payoutAmountRemaining = Math.max(0, minimumPayoutAmount - availablePayoutBalance);
  const payoutProgressPercent = Math.min(100, Math.max(0, (availablePayoutBalance / minimumPayoutAmount) * 100));
  const canManageArtistEarnings = Boolean(summary?.can_manage_artist_earnings);
  const isLabelTeamScope = summary?.scope_type === 'label_team';
  const savedPayoutProfile = summary?.payout_profile || null;
  const availablePayoutMethods = payoutMethods.filter((method) => method.value !== 'paypal' || summary?.paypal_payout_enabled);
  const selectedMethod = payoutMethods.find((method) => method.value === paymentMethod);
  const displayPaymentMethod = paymentMethod || (savedPayoutProfile?.payment_method === 'paypal' && !summary?.paypal_payout_enabled ? '' : savedPayoutProfile?.payment_method) || '';
  const displayPaymentDetails = formatSavedPayoutDetails(
    displayPaymentMethod,
    paymentDetails || savedPayoutProfile?.payment_details || ''
  );
  const usageImportEntries = (summary?.transaction_history || []).filter((entry) => {
    const sourcePlatform = String(entry.source_platform || '').trim().toLowerCase();
    const hasUsageStreams = Number(entry.stream_count || 0) > 0;
    const looksLikeUsageEstimate = String(entry.type || '').trim().toLowerCase() === 'estimate' && usagePlatforms.has(sourcePlatform);
    return hasUsageStreams || looksLikeUsageEstimate;
  });
  const groupedUsageImportEntries = Object.values(usageImportEntries.reduce((acc, entry) => {
    const key = [
      entry.created_at || '',
      entry.release_id || '',
      entry.period || '',
      entry.source_platform || '',
      entry.description || entry.source || '',
      entry.stream_count || 0,
      entry.split_role || '',
      entry.split_email || '',
    ].join('::');
    const bucket = acc[key] || {
      id: entry.id || key,
      created_at: entry.created_at,
      release_id: entry.release_id,
      period: entry.period || entry.source || 'Royalty Import',
      source_platform: entry.source_platform,
      description: entry.description || entry.source,
      stream_count: Number(entry.stream_count || 0),
      credited_amount: 0,
      estimated_amount: 0,
      gross_amount: 0,
      platform_fee_amount: 0,
      estimated_gross_amount: 0,
      estimated_platform_fee_amount: 0,
    };
    const entryType = String(entry.type || '').trim().toLowerCase();
    if (entryType === 'estimate') {
      bucket.estimated_amount = Number(bucket.estimated_amount || 0) + Number(entry.estimated_amount || entry.amount || 0);
      bucket.estimated_gross_amount = Number(bucket.estimated_gross_amount || 0) + Number(entry.estimated_gross_amount || entry.estimated_amount || entry.amount || 0);
      bucket.estimated_platform_fee_amount = Number(bucket.estimated_platform_fee_amount || 0) + Number(entry.estimated_platform_fee_amount || 0);
    } else {
      bucket.credited_amount = Number(bucket.credited_amount || 0) + Math.max(0, Number(entry.amount || 0));
      bucket.gross_amount = Number(bucket.gross_amount || 0) + Number(entry.gross_amount || entry.amount || 0);
      bucket.platform_fee_amount = Number(bucket.platform_fee_amount || 0) + Number(entry.platform_fee_amount || 0);
    }
    acc[key] = bucket;
    return acc;
  }, {})).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const totalImportedStreams = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.stream_count || 0), 0);
  const totalImportedCredits = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.credited_amount || 0), 0);
  const totalImportedGross = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.gross_amount || 0), 0);
  const totalImportedFees = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.platform_fee_amount || 0), 0);
  const totalImportedEstimated = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.estimated_amount || 0), 0);
  const totalImportedEstimatedGross = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.estimated_gross_amount || 0), 0);
  const totalImportedEstimatedFees = groupedUsageImportEntries.reduce((sum, entry) => sum + Number(entry.estimated_platform_fee_amount || 0), 0);
  const latestUsageImportAt = groupedUsageImportEntries.reduce((latest, entry) => {
    if (!entry?.created_at) return latest;
    if (!latest) return entry.created_at;
    return entry.created_at > latest ? entry.created_at : latest;
  }, '');

  const loadSummary = useCallback(async () => {
    const loadingTimer = window.setTimeout(() => setLoading(false), 2500);
    try {
      const { data } = await bankAPI.getSummary();
      setSummary(data);
    } catch (err) {
      console.error('Failed to load bank summary:', err);
    } finally {
      window.clearTimeout(loadingTimer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canAccessBank) {
      loadSummary();
    } else {
      setLoading(false);
    }
  }, [canAccessBank, loadSummary]);

  useEffect(() => {
    if (savedPayoutProfile?.payment_method) {
      setPaymentMethod(savedPayoutProfile.payment_method === 'paypal' && !summary?.paypal_payout_enabled ? '' : savedPayoutProfile.payment_method);
    }
    if (savedPayoutProfile?.payment_details) {
      setPaymentDetails(savedPayoutProfile.payment_details);
      if (savedPayoutProfile?.payment_method === 'bank_transfer') {
        setBankTransferDetails(parseBankTransferDetails(savedPayoutProfile.payment_details));
      }
    }
  }, [savedPayoutProfile?.payment_method, savedPayoutProfile?.payment_details, summary?.paypal_payout_enabled]);

  const syncBankTransferField = (field, value) => {
    setBankTransferDetails((current) => ({
      ...current,
      [field]: field.includes('routing') || field.includes('account_number')
        ? digitsOnly(value)
        : value,
    }));
  };

  const handlePaymentMethodChange = (nextMethod) => {
    setPaymentMethod(nextMethod);
    setError('');
    setPayoutProfileFeedback('');

    if (nextMethod === 'bank_transfer') {
      if (savedPayoutProfile?.payment_method === 'bank_transfer' && savedPayoutProfile?.payment_details) {
        setBankTransferDetails(parseBankTransferDetails(savedPayoutProfile.payment_details));
      } else {
        setBankTransferDetails(emptyBankTransferDetails);
      }
      setPaymentDetails('');
      return;
    }

    if (savedPayoutProfile?.payment_method === nextMethod && savedPayoutProfile?.payment_details) {
      setPaymentDetails(savedPayoutProfile.payment_details);
    } else {
      setPaymentDetails('');
    }
  };

  const getSerializedPaymentDetails = useCallback(() => {
    if (paymentMethod === 'bank_transfer') {
      return serializeBankTransferDetails(bankTransferDetails);
    }
    return paymentDetails.trim();
  }, [bankTransferDetails, paymentDetails, paymentMethod]);

  const validatePaymentDetails = useCallback(() => {
    if (!paymentMethod.trim()) {
      return 'Please select a payment method';
    }

    if (paymentMethod === 'bank_transfer') {
      const accountHolderName = String(bankTransferDetails.account_holder_name || '').trim();
      const bankName = String(bankTransferDetails.bank_name || '').trim();
      const routingNumber = digitsOnly(bankTransferDetails.routing_number || '');
      const accountNumber = digitsOnly(bankTransferDetails.account_number || '');
      const confirmAccountNumber = digitsOnly(bankTransferDetails.confirm_account_number || '');

      if (!accountHolderName) return 'Please enter the account holder name';
      if (!bankName) return 'Please enter the bank name';
      if (routingNumber.length !== 9) return 'Routing number must be 9 digits';
      if (accountNumber.length < 4) return 'Please enter a valid account number';
      if (accountNumber !== confirmAccountNumber) return 'Account numbers do not match';
      return '';
    }

    if (!paymentDetails.trim()) {
      return 'Please enter payment details';
    }

    return '';
  }, [bankTransferDetails, paymentDetails, paymentMethod]);

  const handleSavePayoutProfile = async () => {
    setError('');
    setPayoutProfileFeedback('');
    if (manualReviewLocked) {
      setError('Your account is under manual review. Payout details are locked until the review is cleared.');
      return;
    }

    const validationError = validatePaymentDetails();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSavingPayoutProfile(true);
    try {
      const { data } = await bankAPI.savePayoutProfile({
        payment_method: paymentMethod,
        payment_details: getSerializedPaymentDetails(),
      });
      setSummary((current) => ({
        ...(current || {}),
        payout_profile: data.payout_profile,
      }));
      setPayoutProfileFeedback('Payout details saved. Future payout requests will reuse them.');
      await refreshUser();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save payout details');
    } finally {
      setSavingPayoutProfile(false);
    }
  };

  const handleWithdraw = async () => {
    setError('');
    if (manualReviewLocked) {
      setError('Your account is under manual review. Payout requests are frozen until the review is cleared.');
      return;
    }

    const amount = parseFloat(withdrawAmount);
    if (isNaN(amount) || amount <= 0) {
      setError('Please enter a valid amount');
      return;
    }
    if (amount < minimumPayoutAmount) {
      setError(`The minimum payout amount is $${minimumPayoutAmount.toFixed(2)}`);
      return;
    }
    if (amount > availablePayoutBalance) {
      setError('Insufficient balance');
      return;
    }
    const validationError = validatePaymentDetails();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await bankAPI.withdraw({
        amount,
        payment_method: paymentMethod,
        payment_details: getSerializedPaymentDetails()
      });
      setWithdrawOpen(false);
      setWithdrawAmount('');
      await loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to request withdrawal');
    } finally {
      setSubmitting(false);
    }
  };

  const handleComplianceUpload = async (e) => {
    e.preventDefault();
    if (!complianceFile || !complianceFormType) return;
    if (manualReviewLocked) {
      setComplianceFeedback('Tax and identity documents are locked while manual review is active. Contact support with anything the review team requested.');
      return;
    }
    setComplianceSubmitting(true);
    setComplianceFeedback('');
    try {
      await complianceAPI.upload(complianceFile, complianceFormType);
      setComplianceFile(null);
      setComplianceFormType('');
      await refreshUser();
      await loadSummary();
      setComplianceFeedback('Tax document uploaded and queued for admin verification.');
    } catch (err) {
      setComplianceFeedback(err.response?.data?.detail || 'Failed to upload tax document.');
    } finally {
      setComplianceSubmitting(false);
    }
  };

  const handleDownloadMonthlyCsv = async () => {
    setError('');
    try {
      const { data } = await bankAPI.downloadMonthlyStatement();
      const blob = new Blob([data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bank-statement-${new Date().toISOString().slice(0, 7)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to download monthly CSV report.');
    }
  };

  if (!canAccessBank) {
    return (
      <Layout>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center py-20">
            <Wallet className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">Access Restricted</h3>
            <p className="text-gray-400">
              This section is not available for viewer accounts.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="font-unbounded text-2xl sm:text-3xl font-bold text-white" data-testid="bank-title">
              Bank & Royalties
            </h1>
            <p className="text-gray-400 mt-1">
              {canRequestPayout ? 'Manage your earnings and withdrawal requests' : 'Review your earnings and royalty history'}
              {canSeePayoutAction && ` · $${minimumPayoutAmount.toFixed(2)} minimum payout`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadMonthlyCsv}
              className="border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.08]"
            >
              <Download className="w-4 h-4 mr-2" />
              Download Monthly CSV
            </Button>
            {canSeePayoutAction && (
              <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
                <DialogTrigger asChild>
                  <Button
                    className="bg-[#0070f3] hover:bg-[#328bf6] text-white"
                    disabled={manualReviewLocked || complianceStatus !== 'VERIFIED' || availablePayoutBalance < minimumPayoutAmount}
                    data-testid="withdraw-btn"
                  >
                    <ArrowDownToLine className="w-4 h-4 mr-2" />
                    Request Payout
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-surface border-white/10">
                  <DialogHeader>
                    <DialogTitle className="text-white">Request Payout</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                  {error && (
                    <div className="p-3 rounded bg-red-500/10 border border-red-500/50 text-red-400 text-sm">
                      {error}
                    </div>
                  )}

                  <div>
                    <Label className="text-gray-300">Amount</Label>
                    <div className="relative mt-1">
                      <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <Input
                        type="number"
                        step="0.01"
                        min={minimumPayoutAmount}
                        value={withdrawAmount}
                        onChange={(e) => setWithdrawAmount(e.target.value)}
                        placeholder="0.00"
                        className="pl-10 bg-surface-elevated border-white/10 text-white"
                        data-testid="withdraw-amount"
                      />
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      Available: ${availablePayoutBalance.toFixed(2)} · Minimum payout: ${minimumPayoutAmount.toFixed(2)}
                    </p>
                  </div>

                  <div>
                    <Label className="text-gray-300">Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={handlePaymentMethodChange}>
                      <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="payment-method">
                        <SelectValue placeholder="Select method" />
                      </SelectTrigger>
                      <SelectContent className="bg-surface border-white/10">
                        {availablePayoutMethods.map((method) => (
                          <SelectItem key={method.value} value={method.value} className="text-white">
                            {method.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selectedMethod?.hint && (
                      <p className="text-xs text-gray-500 mt-2">{selectedMethod.hint}</p>
                    )}
                  </div>

                  <div>
                    <Label className="text-gray-300">Payment Details</Label>
                    {paymentMethod === 'bank_transfer' ? (
                      <div className="mt-1 grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <Input
                            value={bankTransferDetails.account_holder_name}
                            onChange={(e) => syncBankTransferField('account_holder_name', e.target.value)}
                            placeholder="Account holder name"
                            className="bg-surface-elevated border-white/10 text-white"
                            data-testid="payment-details-account-holder"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Input
                            value={bankTransferDetails.bank_name}
                            onChange={(e) => syncBankTransferField('bank_name', e.target.value)}
                            placeholder="Bank name"
                            className="bg-surface-elevated border-white/10 text-white"
                            data-testid="payment-details-bank-name"
                          />
                        </div>
                        <div>
                          <Input
                            value={bankTransferDetails.routing_number}
                            onChange={(e) => syncBankTransferField('routing_number', e.target.value)}
                            placeholder="Routing number"
                            inputMode="numeric"
                            maxLength={9}
                            className="bg-surface-elevated border-white/10 text-white"
                            data-testid="payment-details-routing"
                          />
                        </div>
                        <div>
                          <Select
                            value={bankTransferDetails.account_type}
                            onValueChange={(value) => syncBankTransferField('account_type', value)}
                          >
                            <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                              <SelectValue placeholder="Account type" />
                            </SelectTrigger>
                            <SelectContent className="bg-surface border-white/10">
                              <SelectItem value="checking" className="text-white">Checking</SelectItem>
                              <SelectItem value="savings" className="text-white">Savings</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Input
                            value={bankTransferDetails.account_number}
                            onChange={(e) => syncBankTransferField('account_number', e.target.value)}
                            placeholder="Account number"
                            inputMode="numeric"
                            className="bg-surface-elevated border-white/10 text-white"
                            data-testid="payment-details-account-number"
                          />
                        </div>
                        <div>
                          <Input
                            value={bankTransferDetails.confirm_account_number}
                            onChange={(e) => syncBankTransferField('confirm_account_number', e.target.value)}
                            placeholder="Confirm account number"
                            inputMode="numeric"
                            className="bg-surface-elevated border-white/10 text-white"
                            data-testid="payment-details-account-number-confirm"
                          />
                        </div>
                      </div>
                    ) : (
                      <Input
                        value={paymentDetails}
                        onChange={(e) => setPaymentDetails(e.target.value)}
                        placeholder={
                          paymentMethod === 'venmo'
                            ? 'Venmo handle'
                            : paymentMethod === 'cash_app'
                            ? '$cashtag'
                            : 'Tell us exactly where to send the payout'
                        }
                        className="mt-1 bg-surface-elevated border-white/10 text-white"
                        data-testid="payment-details"
                      />
                    )}
                    {savedPayoutProfile && (
                      <p className="text-xs text-gray-500 mt-2">
                        Prefilled from your saved payout details. Update the saved profile above if they change.
                      </p>
                    )}
                    <p className="text-xs text-gray-500 mt-2">
                      {paymentMethod === 'bank_transfer'
                        ? 'Enter ACH-ready bank transfer details so payouts can be sent correctly.'
                        : 'You can use any payout rail that works for you. Add clear instructions so the team can process it correctly.'}
                    </p>
                  </div>

                  <Button
                    onClick={handleWithdraw}
                    disabled={submitting}
                    className="w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                    data-testid="submit-withdrawal"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      'Request Payout'
                    )}
                  </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>

        <div className="mb-8 rounded-xl border border-white/10 bg-surface p-6">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-3 mb-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${complianceStatus === 'VERIFIED' ? 'bg-emerald-500/15' : 'bg-amber-500/15'}`}>
                  {complianceStatus === 'VERIFIED' ? <CheckCircle2 className="w-5 h-5 text-emerald-300" /> : <XCircle className="w-5 h-5 text-amber-300" />}
                </div>
                <div>
                  <h2 className="font-unbounded text-lg text-white">Tax Compliance</h2>
                  <p className="text-sm text-gray-400">Upload your tax form here to unlock payout requests.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm">
                <span className={`px-2.5 py-1 rounded-full border text-xs font-medium ${complianceStatus === 'VERIFIED' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
                  {complianceStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING'}
                </span>
                <span className="text-gray-400">
                  {complianceStatus === 'VERIFIED'
                    ? 'Identity Verified & Payouts Active'
                    : 'Pending (Tax Form Required)'}
                </span>
              </div>
            </div>

            <form onSubmit={handleComplianceUpload} className="w-full lg:max-w-md">
              <Label className="text-gray-300">IRS form type</Label>
              <Select value={complianceFormType} onValueChange={setComplianceFormType} disabled={manualReviewLocked}>
                <SelectTrigger className="mt-1 mb-3 bg-surface-elevated border-white/10 text-white">
                  <SelectValue placeholder="Choose your completed form" />
                </SelectTrigger>
                <SelectContent className="bg-surface border-white/10">
                  <SelectItem value="w9">W-9 · US person</SelectItem>
                  <SelectItem value="w8ben">W-8BEN · Foreign individual</SelectItem>
                  <SelectItem value="w8bene">W-8BEN-E · Foreign entity</SelectItem>
                </SelectContent>
              </Select>
              <Label className="text-gray-300">Upload Tax Document</Label>
              <Input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setComplianceFile(e.target.files?.[0] || null)}
                disabled={manualReviewLocked}
                className="mt-1 bg-surface-elevated border-white/10 text-white file:mr-4 file:rounded-md file:border-0 file:bg-[#0070f3] file:px-4 file:py-2 file:text-white"
              />
              <p className="mt-2 text-xs text-gray-500">Accepted formats: PDF, JPG, PNG.</p>
              {complianceFeedback && (
                <div className={`mt-3 rounded-lg border px-4 py-3 text-sm ${complianceFeedback.toLowerCase().includes('fail') ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'}`}>
                  {complianceFeedback}
                </div>
              )}
              <Button
                type="submit"
                disabled={!complianceFile || !complianceFormType || complianceSubmitting || manualReviewLocked}
                className="mt-3 w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
              >
                {complianceSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 mr-2" />
                    Upload Tax Document
                  </>
                )}
              </Button>
            </form>
          </div>

          <TaxComplianceModule />
        </div>

        <div className="mb-8 rounded-xl border border-white/10 bg-surface p-6">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-lg bg-[#0070f3]/15 flex items-center justify-center">
              <ArrowDownToLine className="w-5 h-5 text-[#66a8ff]" />
            </div>
            <div>
              <h2 className="font-unbounded text-lg text-white">Payout Options</h2>
              <p className="text-sm text-gray-400">Pick how you want to receive money before you submit a payout request.</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {availablePayoutMethods.map((method) => (
              <button
                key={method.value}
                type="button"
                onClick={() => handlePaymentMethodChange(method.value)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  paymentMethod === method.value
                    ? 'border-[#0070f3]/40 bg-[#0070f3]/10'
                    : 'border-white/10 bg-surface-elevated hover:border-white/20'
                }`}
              >
                <p className="text-white font-semibold">{method.label}</p>
                <p className="text-sm text-gray-400 mt-2">{method.hint}</p>
              </button>
            ))}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-white">Saved payout details</p>
                  <p className="text-sm text-gray-400">
                    {savedPayoutProfile ? 'These details will prefill payout requests.' : 'Enter your payout route once and keep reusing it.'}
                  </p>
                </div>
                {savedPayoutProfile?.updated_at && (
                  <span className="text-xs text-gray-500">
                    Updated {new Date(savedPayoutProfile.updated_at).toLocaleDateString()}
                  </span>
                )}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-gray-300">Payout Method</Label>
                  <Select value={paymentMethod} onValueChange={handlePaymentMethodChange}>
                    <SelectTrigger className="mt-1 bg-surface-elevated border-white/10 text-white" data-testid="saved-payment-method">
                      <SelectValue placeholder="Select method" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface border-white/10">
                      {availablePayoutMethods.map((method) => (
                        <SelectItem key={method.value} value={method.value} className="text-white">
                          {method.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-gray-300">Payout Details</Label>
                  {paymentMethod === 'bank_transfer' ? (
                    <div className="mt-1 grid gap-3">
                      <Input
                        value={bankTransferDetails.account_holder_name}
                        onChange={(e) => syncBankTransferField('account_holder_name', e.target.value)}
                        placeholder="Account holder name"
                        className="bg-surface-elevated border-white/10 text-white"
                        data-testid="saved-payment-details-account-holder"
                      />
                      <Input
                        value={bankTransferDetails.bank_name}
                        onChange={(e) => syncBankTransferField('bank_name', e.target.value)}
                        placeholder="Bank name"
                        className="bg-surface-elevated border-white/10 text-white"
                        data-testid="saved-payment-details-bank-name"
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          value={bankTransferDetails.routing_number}
                          onChange={(e) => syncBankTransferField('routing_number', e.target.value)}
                          placeholder="Routing number"
                          inputMode="numeric"
                          maxLength={9}
                          className="bg-surface-elevated border-white/10 text-white"
                          data-testid="saved-payment-details-routing"
                        />
                        <Select
                          value={bankTransferDetails.account_type}
                          onValueChange={(value) => syncBankTransferField('account_type', value)}
                        >
                          <SelectTrigger className="bg-surface-elevated border-white/10 text-white">
                            <SelectValue placeholder="Account type" />
                          </SelectTrigger>
                          <SelectContent className="bg-surface border-white/10">
                            <SelectItem value="checking" className="text-white">Checking</SelectItem>
                            <SelectItem value="savings" className="text-white">Savings</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          value={bankTransferDetails.account_number}
                          onChange={(e) => syncBankTransferField('account_number', e.target.value)}
                          placeholder="Account number"
                          inputMode="numeric"
                          className="bg-surface-elevated border-white/10 text-white"
                          data-testid="saved-payment-details-account-number"
                        />
                        <Input
                          value={bankTransferDetails.confirm_account_number}
                          onChange={(e) => syncBankTransferField('confirm_account_number', e.target.value)}
                          placeholder="Confirm account number"
                          inputMode="numeric"
                          className="bg-surface-elevated border-white/10 text-white"
                          data-testid="saved-payment-details-account-number-confirm"
                        />
                      </div>
                    </div>
                  ) : (
                    <Input
                      value={paymentDetails}
                      onChange={(e) => setPaymentDetails(e.target.value)}
                      placeholder={
                        paymentMethod === 'venmo'
                          ? 'Venmo handle or email'
                          : paymentMethod === 'cash_app'
                          ? '$cashtag or phone number'
                          : 'Enter the destination details'
                      }
                      className="mt-1 bg-surface-elevated border-white/10 text-white"
                      data-testid="saved-payment-details"
                    />
                  )}
                </div>
              </div>

              {payoutProfileFeedback && (
                <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                  {payoutProfileFeedback}
                </div>
              )}

              {displayPaymentMethod && displayPaymentDetails && (
                <div className="mt-4 rounded-lg border border-white/10 bg-surface-elevated/70 px-4 py-3 text-sm text-gray-300">
                  <p className="font-medium text-white">Current saved route</p>
                  <p className="mt-1 capitalize">
                    {payoutMethods.find((method) => method.value === displayPaymentMethod)?.label || displayPaymentMethod}
                  </p>
                  <p className="mt-1 break-words text-gray-400">{displayPaymentDetails}</p>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-4 text-sm text-gray-300">
              <p className="font-medium text-white mb-1">How it works</p>
              <p>
                Save your payout route here first. When you request a payout, the Request Payout form will use the same details automatically.
              </p>
              {paymentMethod === 'bank_transfer' && (
                <p className="mt-3 text-xs text-gray-400">
                  For bank transfers, save the account holder name, bank name, routing number, account type, and account number so ACH payouts can be processed without follow-up.
                </p>
              )}
              <Button
                type="button"
                onClick={handleSavePayoutProfile}
                disabled={savingPayoutProfile || manualReviewLocked}
                className="mt-4 w-full bg-[#0070f3] hover:bg-[#328bf6] text-white"
                data-testid="save-payout-profile"
              >
                {savingPayoutProfile ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Payout Details'
                )}
              </Button>
            </div>
          </div>
        </div>

        {loading && !summary ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
          </div>
        ) : (
          <>
            <ManualReviewNotice user={user} className="mb-6" />

            {summary?.is_read_only && !canManageArtistEarnings && (
              <div className="mb-6 rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10 p-4 text-sm text-blue-100">
                This is your read-only earnings view. It shows the royalties credited to your account so you can verify your split history at any time.
              </div>
            )}

            {summary?.is_read_only && canManageArtistEarnings && (
              <div className="mb-6 rounded-lg border border-[#0070f3]/25 bg-[#0070f3]/10 p-4 text-sm text-blue-100">
                Your own payouts are read-only, and this page lets you review artist earnings on your team. Earnings adjustments stay internal until they have been cleared by The Record Base.
              </div>
            )}

            {isLabelTeamScope && (
              <div className="mb-6 rounded-lg border border-white/10 bg-white/5 p-4 text-sm text-gray-200">
                This view is scoped to your label team, so the balance, releases, and payouts reflect the full earnings picture assigned by the owner.
              </div>
            )}

            {/* Balance Cards */}
            <div className="grid sm:grid-cols-3 gap-6 mb-8">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
                data-testid="balance-card"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
                    <Wallet className="w-5 h-5 text-[#0070f3]" />
                  </div>
                  <span className="text-gray-400">Available Funds</span>
                </div>
                <p className="font-unbounded text-3xl font-bold text-white">
                  ${overviewBalance.toFixed(2)}
                </p>
                {isLabelTeamScope && (
                  <p className="mt-2 text-xs text-gray-400">Your requestable balance: ${availablePayoutBalance.toFixed(2)}. Team members request their own earnings.</p>
                )}
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10" aria-label={`${payoutProgressPercent.toFixed(0)}% toward payout minimum`}>
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all"
                    style={{ width: `${payoutProgressPercent}%` }}
                  />
                </div>
                <p className={`mt-2 text-xs ${payoutAmountRemaining > 0 ? 'text-gray-400' : 'text-emerald-300'}`}>
                  {payoutAmountRemaining > 0
                    ? `$${payoutAmountRemaining.toFixed(2)} away from the $${minimumPayoutAmount.toFixed(2)} payout minimum`
                    : `Payout minimum reached · $${minimumPayoutAmount.toFixed(2)} minimum`}
                </p>
                {complianceStatus !== 'VERIFIED' && (
                  <p className="mt-3 text-xs text-amber-300">Pending (Tax Form Required)</p>
                )}
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
                    <Clock className="w-5 h-5 text-amber-400" />
                  </div>
                  <span className="text-gray-400">Pending Withdrawals</span>
                </div>
                <p className="font-unbounded text-3xl font-bold text-white">
                  ${(summary?.pending_withdrawals || 0).toFixed(2)}
                </p>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                    <PiggyBank className="w-5 h-5 text-emerald-400" />
                  </div>
                  <span className="text-gray-400">Total Credits</span>
                </div>
                <p className="font-unbounded text-3xl font-bold text-white">
                  ${(summary?.net_income || 0).toFixed(2)}
                </p>
              </motion.div>
            </div>

            <div className="grid sm:grid-cols-3 gap-6 mb-8">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-cyan-500/20 flex items-center justify-center">
                    <Upload className="w-5 h-5 text-cyan-300" />
                  </div>
                  <span className="text-gray-400">Imported Streams</span>
                </div>
                <p className="font-unbounded text-3xl font-bold text-white">
                  {totalImportedStreams.toLocaleString()}
                </p>
                <p className="mt-3 text-xs text-gray-400">
                  Stream counts from imported usage and royalty reports; estimates are not withdrawable.
                </p>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                    <PiggyBank className="w-5 h-5 text-emerald-400" />
                  </div>
                  <span className="text-gray-400">Imported Earnings</span>
                </div>
                <p className="font-unbounded text-3xl font-bold text-white">
                  {formatMoney(totalImportedCredits)}
                </p>
                <p className="mt-3 text-xs text-gray-400">
                  Real credited earnings currently tied to imported stream rows.
                </p>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="p-6 rounded-lg bg-surface border border-white/10"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
                    <Clock className="w-5 h-5 text-amber-400" />
                  </div>
                  <span className="text-gray-400">Last Import</span>
                </div>
                <p className="font-unbounded text-3xl font-bold text-white">
                  {latestUsageImportAt ? formatShortDate(latestUsageImportAt) : 'N/A'}
                </p>
                <p className="mt-3 text-xs text-gray-400">
                  Most recent stream import date reflected in your earnings.
                </p>
              </motion.div>
            </div>

            {canManageArtistEarnings && (
              <>
                <div className="grid sm:grid-cols-3 gap-6 mb-8">
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-6 rounded-lg bg-surface border border-white/10"
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-lg bg-[#0070f3]/20 flex items-center justify-center">
                        <Users className="w-5 h-5 text-[#0070f3]" />
                      </div>
                      <span className="text-gray-400">Managed Artists</span>
                    </div>
                    <p className="font-unbounded text-3xl font-bold text-white">
                      {summary?.team_artist_totals?.artist_count || 0}
                    </p>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className="p-6 rounded-lg bg-surface border border-white/10"
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                        <PiggyBank className="w-5 h-5 text-emerald-400" />
                      </div>
                      <span className="text-gray-400">Artist Balance After Debits</span>
                    </div>
                    <p className="font-unbounded text-3xl font-bold text-white">
                      ${(summary?.team_artist_totals?.total_net_income || 0).toFixed(2)}
                    </p>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="p-6 rounded-lg bg-surface border border-white/10"
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
                        <Clock className="w-5 h-5 text-amber-400" />
                      </div>
                      <span className="text-gray-400">Artist Pending Payouts</span>
                    </div>
                    <p className="font-unbounded text-3xl font-bold text-white">
                      ${(summary?.team_artist_totals?.total_pending_withdrawals || 0).toFixed(2)}
                    </p>
                  </motion.div>
                </div>

                <div className="grid sm:grid-cols-2 gap-6 mb-8">
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Estimated streaming income</p>
                    <p className="mt-2 font-unbounded text-3xl text-white">
                      ${(summary?.team_artist_totals?.total_estimated_income || 0).toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-surface-elevated p-5">
                    <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Estimated usage rows</p>
                    <p className="mt-2 font-unbounded text-3xl text-white">
                      {(summary?.team_artist_totals?.total_estimated_streams || 0).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-surface border border-white/10 p-6 mb-8">
                  <h2 className="font-unbounded font-semibold text-white mb-6">
                    {isLabelTeamScope ? 'Label Earnings Overview' : 'Earnings Overview'}
                  </h2>

                  {(summary?.team_artist_breakdown || []).length === 0 ? (
                    <div className="text-center py-10">
                      <Users className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                      <p className="text-gray-400">No label earnings are linked to your team yet</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-gray-500 border-b border-white/10">
                            <th className="pb-3 font-medium">Label / Team</th>
                            <th className="pb-3 font-medium">Members</th>
                            <th className="pb-3 font-medium">Available</th>
                            <th className="pb-3 font-medium">Credited</th>
                            <th className="pb-3 font-medium">Estimated</th>
                            <th className="pb-3 font-medium">Estimated Streams</th>
                            <th className="pb-3 font-medium">Pending Payouts</th>
                            <th className="pb-3 font-medium">Last Activity</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(summary?.team_artist_breakdown || []).map((artist) => (
                            <tr key={artist.user_id} className="border-b border-white/5 last:border-b-0">
                              <td className="py-4 pr-4">
                                <p className="text-white">{artist.name}</p>
                                <p className="text-xs text-gray-500 mt-1">{artist.email}</p>
                              </td>
                              <td className="py-4 pr-4 text-gray-300">{artist.member_count || 0}</td>
                              <td className="py-4 pr-4 text-white">${Number(artist.available_balance || 0).toFixed(2)}</td>
                              <td className="py-4 pr-4 text-emerald-400 font-semibold">${Number(artist.total_credited || 0).toFixed(2)}</td>
                              <td className="py-4 pr-4 text-cyan-300 font-semibold">${Number(artist.estimated_income || 0).toFixed(2)}</td>
                              <td className="py-4 pr-4 text-gray-300">{Number(artist.estimated_streams || 0).toLocaleString()}</td>
                              <td className="py-4 pr-4 text-amber-300">${Number(artist.pending_withdrawals || 0).toFixed(2)}</td>
                              <td className="py-4 text-gray-400">
                                {artist.last_activity ? new Date(artist.last_activity).toLocaleDateString() : 'N/A'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="rounded-lg bg-surface border border-white/10 p-6 mb-8">
              <h2 className="font-unbounded font-semibold text-white mb-6">Earnings By Release</h2>

              {(summary?.release_breakdown || []).length === 0 ? (
                <div className="text-center py-10">
                  <PiggyBank className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-400">No release earnings yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-white/10">
                        <th className="pb-3 font-medium">Release</th>
                        <th className="pb-3 font-medium">Credits</th>
                        <th className="pb-3 font-medium">Latest Payment</th>
                        <th className="pb-3 font-medium">Earned</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(summary?.release_breakdown || []).map((item) => (
                        <tr key={item.release_id} className="border-b border-white/5 last:border-b-0">
                          <td className="py-4 pr-4 text-white">{item.release_title}</td>
                          <td className="py-4 pr-4 text-gray-300">{item.entries}</td>
                          <td className="py-4 pr-4 text-gray-400">
                            {item.latest_paid_at ? new Date(item.latest_paid_at).toLocaleDateString() : 'N/A'}
                          </td>
                          <td className="py-4 text-emerald-400 font-semibold">${Number(item.total_earnings || 0).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-lg bg-surface border border-white/10 p-6 mb-8">
              <h2 className="font-unbounded font-semibold text-white mb-6">Earnings By Period</h2>

              {(summary?.period_breakdown || []).length === 0 ? (
                <div className="text-center py-10">
                  <Clock className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-400">No royalty periods yet</p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {(summary?.period_breakdown || []).map((item) => (
                    <div key={item.period} className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-gray-500 mb-2">{item.period}</p>
                      <p className="font-unbounded text-2xl text-white">${Number(item.total_earnings || 0).toFixed(2)}</p>
                      <p className="text-sm text-gray-400 mt-2">{item.entries} credit{item.entries === 1 ? '' : 's'}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg bg-surface border border-white/10 p-6 mb-8">
              <h2 className="font-unbounded font-semibold text-white mb-2">Imported Stream Activity</h2>
              <p className="text-sm text-gray-400 mb-6">
                Usage estimates are informational and do not add to your payout balance. Credited amounts come from royalty reports and account credits.
              </p>

              <div className="grid gap-4 sm:grid-cols-2 mb-6">
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Imported credits</p>
                  <p className="mt-2 font-unbounded text-2xl text-emerald-400">{formatMoney(totalImportedCredits)}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Estimated usage value</p>
                  <p className="mt-2 font-unbounded text-2xl text-cyan-300">{formatMoney(totalImportedEstimated)}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Gross imported value</p>
                  <p className="mt-2 font-unbounded text-2xl text-white">{formatMoney(totalImportedGross || totalImportedEstimatedGross)}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-surface-elevated p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-gray-500">TRB plan fees</p>
                  <p className="mt-2 font-unbounded text-2xl text-amber-300">{formatMoney(totalImportedFees + totalImportedEstimatedFees)}</p>
                </div>
              </div>

              {groupedUsageImportEntries.length === 0 ? (
                <div className="text-center py-12">
                  <Upload className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-400">No imported stream activity yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-white/10">
                        <th className="pb-3 font-medium">Import Date</th>
                        <th className="pb-3 font-medium">Platform</th>
                        <th className="pb-3 font-medium">Period</th>
                        <th className="pb-3 font-medium">Streams</th>
                        <th className="pb-3 font-medium">Release / Note</th>
                        <th className="pb-3 font-medium">Gross</th>
                        <th className="pb-3 font-medium">TRB Fee</th>
                        <th className="pb-3 font-medium">Credited</th>
                        <th className="pb-3 font-medium">Estimated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupedUsageImportEntries.map((entry) => {
                        return (
                          <tr key={entry.id} className="border-b border-white/5 last:border-b-0">
                            <td className="py-4 pr-4 text-gray-300">
                              <div>{formatShortDate(entry.created_at)}</div>
                              <div className="mt-1 text-xs text-gray-500">{formatLongDate(entry.created_at)}</div>
                            </td>
                            <td className="py-4 pr-4 text-white">{formatPlatformName(entry.source_platform)}</td>
                            <td className="py-4 pr-4 text-gray-300">{entry.period || entry.source || 'Royalty Import'}</td>
                            <td className="py-4 pr-4 text-white">{Number(entry.stream_count || 0).toLocaleString()}</td>
                            <td className="py-4 pr-4 text-gray-300">{entry.description || entry.source}</td>
                            <td className="py-4 pr-4 text-white font-semibold">{formatMoney(entry.gross_amount || entry.estimated_gross_amount || 0)}</td>
                            <td className="py-4 pr-4 text-amber-300 font-semibold">{formatMoney(entry.platform_fee_amount || entry.estimated_platform_fee_amount || 0)}</td>
                            <td className="py-4 pr-4 text-emerald-400 font-semibold">{formatMoney(entry.credited_amount || 0)}</td>
                            <td className="py-4 text-cyan-300 font-semibold">{formatMoney(entry.estimated_amount || 0)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-lg bg-surface border border-white/10 p-6 mb-8">
              <h2 className="font-unbounded font-semibold text-white mb-6">Transaction History</h2>

              {(summary?.transaction_history || []).length === 0 ? (
                <div className="text-center py-12">
                  <DollarSign className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-400">No royalty transactions yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-white/10">
                        <th className="pb-3 font-medium">Date</th>
                        <th className="pb-3 font-medium">Description</th>
                        <th className="pb-3 font-medium">Streams</th>
                        <th className="pb-3 font-medium">Gross</th>
                        <th className="pb-3 font-medium">TRB Fee</th>
                        <th className="pb-3 font-medium">Amount</th>
                        <th className="pb-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.transaction_history.map((entry) => {
                        const amount = Number(entry.amount || 0);
                        const isEstimate = String(entry.type || '').toLowerCase() === 'estimate';
                        const isCredit = (entry.type || 'Credit').toLowerCase() === 'credit' || amount >= 0;
                        return (
                          <tr key={entry.id} className="border-b border-white/5 last:border-b-0">
                            <td className="py-4 pr-4 text-gray-400">{new Date(entry.created_at).toLocaleDateString()}</td>
                            <td className="py-4 pr-4 text-white">
                              <div>{entry.description || entry.source}</div>
                              {entry.source_platform && (
                                <div className="mt-1 text-xs text-gray-500">
                                  {formatPlatformName(entry.source_platform)} import
                                </div>
                              )}
                            </td>
                            <td className="py-4 pr-4 text-gray-300">
                              {Number(entry.stream_count || 0) > 0 ? Number(entry.stream_count || 0).toLocaleString() : '—'}
                            </td>
                            <td className="py-4 pr-4 text-white">{Number(entry.gross_amount || entry.estimated_gross_amount || 0) > 0 ? formatMoney(entry.gross_amount || entry.estimated_gross_amount || 0) : '—'}</td>
                            <td className="py-4 pr-4 text-amber-300">{Number(entry.platform_fee_amount || entry.estimated_platform_fee_amount || 0) > 0 ? formatMoney(entry.platform_fee_amount || entry.estimated_platform_fee_amount || 0) : '—'}</td>
                            <td className={`py-4 pr-4 font-semibold ${isCredit ? 'text-emerald-400' : 'text-amber-300'}`}>
                              {isEstimate ? 'Not credited' : `${isCredit ? '+' : '-'}$${Math.abs(amount).toFixed(2)}`}
                            </td>
                            <td className="py-4 text-gray-300">{String(entry.type || '').toLowerCase() === 'estimate' ? 'Estimate · not credited' : (entry.status || 'completed')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-lg bg-surface border border-white/10 p-6">
              <h2 className="font-unbounded font-semibold text-white mb-6">
                {canRequestPayout ? 'Withdrawal History' : 'Payout Activity'}
              </h2>
              
              {(summary?.withdrawals || []).length === 0 ? (
                <div className="text-center py-12">
                  <ArrowDownToLine className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-400">{canRequestPayout ? 'No withdrawals yet' : 'No payout requests on this account'}</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {summary.withdrawals.map((w, i) => (
                    <div
                      key={w.id || i}
                      className="flex items-center justify-between p-4 rounded-lg bg-surface-elevated border border-white/5"
                    >
                      <div className="flex items-center gap-4">
                        {w.status === 'pending' ? (
                          <Clock className="w-5 h-5 text-amber-400" />
                        ) : w.status === 'completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : (
                          <XCircle className="w-5 h-5 text-red-400" />
                        )}
                        <div>
                          <p className="text-white font-medium">${w.amount?.toFixed(2)}</p>
                          <p className="text-sm text-gray-400">{w.payment_method}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className={`text-sm capitalize ${
                          w.status === 'pending' ? 'text-amber-400' :
                          w.status === 'completed' ? 'text-emerald-400' : 'text-red-400'
                        }`}>
                          {w.status}
                        </span>
                        <p className="text-xs text-gray-500 mt-1">
                          {new Date(w.created_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Tax Info Placeholder */}
            {canRequestPayout && (
              <div className="mt-6 rounded-lg bg-surface border border-white/10 p-6">
                <h2 className="font-unbounded font-semibold text-white mb-4">Tax Information</h2>
                <p className="text-gray-400 text-sm">
                  Tax documentation and W-9 forms will be available here when you're eligible for payouts.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
